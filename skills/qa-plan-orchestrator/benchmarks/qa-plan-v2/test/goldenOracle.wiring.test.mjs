// Task 6.4: wiring scoreGoldenOracle into the eval harness. LLM_GRADER_BRIDGE=stub
// is the headless-safe default (grounding fact 11) — every test that doesn't
// explicitly pre-seed a judge result runs under stub mode so no live judge call
// is ever attempted here.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  scoreGoldenOracle, loadGoldenLeaves,
  loadCalibrationReplaySets, buildCalibrationReplayManifest, scoreThreeTrialCalibration,
} from '../lib/goldenOracle.mjs'
import { sha256Hex } from '../lib/judgeDispatchReceipt.mjs'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const SKILL_ROOT = resolve(__dirname, '..', '..', '..') // skills/qa-plan-orchestrator
const GOLDENS_DIR = resolve(__dirname, '..', 'goldens')
const RUBRIC_PATH = resolve(__dirname, '..', 'perPhase', 'graderPrompts', 'goldenOracle.md')
const RUN_EVAL = resolve(__dirname, '..', 'run-eval.mjs')

const PLAN = [
  '        * <P1> Sort metric ascending on column axis',
  '        * <P2> Ascending metric sort on the column axis',
].join('\n')

// Real, committed golden, read through the REAL production loadGoldenLeaves — no
// mocking, no parallel reimplementation. Used by several tests to pin real counts
// (golden leaf count, calibration labels) instead of hardcoding numbers that would
// silently drift if the fixture is ever regenerated.
async function realGoldenLeaves() {
  return loadGoldenLeaves('BCIN-8337')
}

function realCalibrationSet() {
  return JSON.parse(readFileSync(join(GOLDENS_DIR, 'BCIN-8337.calibration.json'), 'utf8'))
}

function realRule3Set() {
  return JSON.parse(readFileSync(join(GOLDENS_DIR, 'rubric-rule3.calibration.json'), 'utf8'))
}

describe('scoreGoldenOracle — stub mode (headless-safe default)', () => {
  let runDir
  let savedBridge
  let savedJudgeModel

  beforeEach(() => {
    runDir = mkdtempSync(join(tmpdir(), 'golden-oracle-wiring-'))
    savedBridge = process.env.LLM_GRADER_BRIDGE
    savedJudgeModel = process.env.GOLDEN_ORACLE_JUDGE_MODEL
    process.env.LLM_GRADER_BRIDGE = 'stub'
  })

  afterEach(() => {
    rmSync(runDir, { recursive: true, force: true })
    if (savedBridge === undefined) delete process.env.LLM_GRADER_BRIDGE
    else process.env.LLM_GRADER_BRIDGE = savedBridge
    if (savedJudgeModel === undefined) delete process.env.GOLDEN_ORACLE_JUDGE_MODEL
    else process.env.GOLDEN_ORACLE_JUDGE_MODEL = savedJudgeModel
  })

  it('computes mechanical size, writes the recall manifest, and leaves recall/calibration null (pending)', async () => {
    process.env.GOLDEN_ORACLE_JUDGE_MODEL = 'claude-test-model'

    const out = await scoreGoldenOracle({ featureId: 'BCIN-8337', planMarkdown: PLAN, runDir })

    expect(out.size).toEqual({ scenarioCount: 2, bytes: Buffer.byteLength(PLAN) })
    expect(out.recallManifestPath).toBe(join(runDir, 'eval', 'golden_oracle_recall_manifest.json'))
    expect(existsSync(out.recallManifestPath)).toBe(true)
    expect(out.recall.judge).toBeNull()
    expect(out.recall.deterministic).toBe(0)
    expect(out.duplicateRate).toBeNull()
    expect(out.calibration).toBeNull()
    // Handoff 2: score record combines manifest fields (judge_model_id,
    // rubric_version) + parse results into ONE bundle.
    expect(out.rubric_version).toBe('v3')
    expect(out.judge_model_id).toBe('claude-test-model')
  })

  it('omits judge_model_id when no judge model is configured', async () => {
    delete process.env.GOLDEN_ORACLE_JUDGE_MODEL

    const out = await scoreGoldenOracle({ featureId: 'BCIN-8337', planMarkdown: PLAN, runDir })

    expect(out.judge_model_id).toBeNull()
    expect(out.rubric_version).toBe('v3')
  })

  // Handoff 4 (optional, cheap): the returned rubricVersion must match the
  // rubric file's own v-string — cross-checked here against the independently
  // pinned calibration fixture's rubric_version (goldenOracle.calibration.test.mjs
  // pins that same fixture to v3 — path-qualified GOLDEN_LEAVES is a judge-facing
  // contract change).
  it('rubric_version matches the rubric file and the calibration fixture v-string', async () => {
    const out = await scoreGoldenOracle({ featureId: 'BCIN-8337', planMarkdown: PLAN, runDir })
    expect(out.rubric_version).toBe(realCalibrationSet().rubric_version)
  })
})

describe('scoreGoldenOracle — manifest mode with a pre-seeded judge result', () => {
  let runDir
  let savedBridge

  beforeEach(() => {
    runDir = mkdtempSync(join(tmpdir(), 'golden-oracle-wiring-manifest-'))
    savedBridge = process.env.LLM_GRADER_BRIDGE
    delete process.env.LLM_GRADER_BRIDGE // defaults to 'manifest', matching llmGrader.mjs
  })

  afterEach(() => {
    rmSync(runDir, { recursive: true, force: true })
    if (savedBridge === undefined) delete process.env.LLM_GRADER_BRIDGE
    else process.env.LLM_GRADER_BRIDGE = savedBridge
  })

  function seedJudgeResult(resultJson) {
    const evalDir = join(runDir, 'eval')
    mkdirSync(evalDir, { recursive: true })
    writeFileSync(join(evalDir, 'golden_oracle_recall_result.json'), JSON.stringify(resultJson), 'utf8')
  }

  // Handoff 1 (binding): a truncated judge response must not be silently
  // scored over the smaller returned subset — recall is penalized against the
  // full golden-leaf count sent to the judge, and the mismatch is visible.
  it('penalizes recall for judge-omitted leaves instead of silently scoring over the truncated subset', async () => {
    const goldenLeaves = await realGoldenLeaves()
    seedJudgeResult({
      rubric_version: 'v2',
      per_leaf: [{ leaf: goldenLeaves[0], verdict: 'covered', evidence: 'Sort integer metric' }],
      dup_pairs: [],
    })

    const out = await scoreGoldenOracle({ featureId: 'BCIN-8337', planMarkdown: PLAN, runDir })

    expect(out.leafCountMismatch).toBe(true)
    expect(out.recall.combined).toBeCloseTo(1 / goldenLeaves.length)
  })

  it('does not flag a mismatch when the judge returns a verdict for every golden leaf', async () => {
    const goldenLeaves = await realGoldenLeaves()
    seedJudgeResult({
      rubric_version: 'v2',
      per_leaf: goldenLeaves.map((leaf) => ({ leaf, verdict: 'missed', evidence: '' })),
      dup_pairs: [],
    })

    const out = await scoreGoldenOracle({ featureId: 'BCIN-8337', planMarkdown: PLAN, runDir })

    expect(out.leafCountMismatch).toBe(false)
    expect(out.recall.combined).toBe(0)
  })

  // AC 12: the recall manifest targets the current plan with real leaves only.
  it('the recall manifest never carries the negative control (real leaves only)', async () => {
    await scoreGoldenOracle({ featureId: 'BCIN-8337', planMarkdown: PLAN, runDir })
    const recall = JSON.parse(readFileSync(join(runDir, 'eval', 'golden_oracle_recall_manifest.json'), 'utf8'))
    const recallTask = recall.requests[0].openclaw.args.task
    expect(recallTask).not.toContain('Marketing Analytics > Dashboard Widgets > unrelated marketing dashboard')
    expect(recallTask).toContain('Sort Rows > objects type > attribute > multi-form')
  })

  // Constraint: the trust gate measures judge quality, never plan drift — changing
  // the CURRENT plan (not the snapshot) leaves calibration/untrusted unchanged.
  // (Full three-trial coverage — including this plan-drift-independence check —
  // lives in the dedicated "three-trial calibration + bundle v3" describe block
  // below; this suite's PRE-existing calibration tests were the old two-file
  // architecture and are superseded there.)

  // Handoff 3 (binding): parseJudgeVerdicts's GOLDEN_ORACLE_MISSING_EVIDENCE
  // must surface, never be swallowed by the composition.
  it('lets GOLDEN_ORACLE_MISSING_EVIDENCE surface instead of being swallowed', async () => {
    seedJudgeResult({
      rubric_version: 'v2',
      per_leaf: [{ leaf: 'Integer', verdict: 'covered', evidence: '' }],
      dup_pairs: [],
    })

    await expect(scoreGoldenOracle({ featureId: 'BCIN-8337', planMarkdown: PLAN, runDir }))
      .rejects.toThrow(/GOLDEN_ORACLE_MISSING_EVIDENCE/)
  })

  // (An evidence-less 'covered' replay verdict must still hard-fail under the new
  // six-file three-trial scheme — see "fails loudly on an evidence-less covered
  // verdict" in the three-trial calibration describe block below.)

  it('stays pending when manifest mode has no judge result written yet', async () => {
    const out = await scoreGoldenOracle({ featureId: 'BCIN-8337', planMarkdown: PLAN, runDir })
    expect(out.recall.judge).toBeNull()
    expect(out.calibration).toBeNull()
    expect(existsSync(out.recallManifestPath)).toBe(true)
  })

  // Reviewer minor (Task 6.4 fix round): seed the judge result from the REAL
  // production loadGoldenLeaves() output end-to-end — not a hand-picked or
  // re-derived leaf string — so the whole pipeline (real xmind -> real depth-aware
  // qualified leaves -> judge manifest key -> parsed verdict -> score bundle) is
  // exercised with the exact identity a live judge would be shown.
  it('scores end-to-end when the judge result is keyed from the real loadGoldenLeaves() output', async () => {
    const goldenLeaves = await loadGoldenLeaves('BCIN-8337')
    const perLeaf = goldenLeaves.map((leaf, i) => (
      i === 0
        ? { leaf, verdict: 'covered', evidence: 'exact qualified leaf string echoed back by the judge' }
        : { leaf, verdict: 'missed', evidence: '' }
    ))
    seedJudgeResult({ rubric_version: 'v2', per_leaf: perLeaf, dup_pairs: [] })

    const out = await scoreGoldenOracle({ featureId: 'BCIN-8337', planMarkdown: PLAN, runDir })

    expect(out.leafCountMismatch).toBe(false)
    expect(out.recall.combined).toBeCloseTo(1 / goldenLeaves.length)
    expect(out.perLeaf[0].leaf).toBe(goldenLeaves[0])
  })
})

// Task 5 (design §5.2, §7): the six-file three-trial calibration replay + bundle
// v3 trust wiring. Supersedes this suite's old two-file calibration tests (see the
// pointer comments left in the block above) — the calibration manifest now
// dispatches THREE identical trials per set (six result files total) and trust
// requires a dispatcher-attested execution identity, not just verdict agreement.
describe('scoreGoldenOracle — three-trial calibration + bundle v3 (design §5.2, Task 5)', () => {
  let runDir
  let savedBridge

  beforeEach(() => {
    runDir = mkdtempSync(join(tmpdir(), 'golden-oracle-wiring-calibration-'))
    savedBridge = process.env.LLM_GRADER_BRIDGE
    delete process.env.LLM_GRADER_BRIDGE // manifest mode
  })
  afterEach(() => {
    rmSync(runDir, { recursive: true, force: true })
    if (savedBridge === undefined) delete process.env.LLM_GRADER_BRIDGE
    else process.env.LLM_GRADER_BRIDGE = savedBridge
  })

  const IDENTITY_A = { provider_route: 'anthropic:direct', resolved_model_id: 'claude-sonnet-5', inference_settings: { temperature: 0 } }
  const IDENTITY_B = { provider_route: 'anthropic:vertex', resolved_model_id: 'claude-sonnet-5', inference_settings: { temperature: 0 } }
  const SIX_REQUEST_IDS = ['trial-1-feature', 'trial-1-rule3', 'trial-2-feature', 'trial-2-rule3', 'trial-3-feature', 'trial-3-rule3']

  // A real judge always quotes evidence for a 'covered' verdict; 'missed' verdicts
  // are exempt. Backfilling here keeps every legitimate-path test honest against
  // assertLeafHasEvidence without hand-writing a quote per label.
  function withEvidence(perLeaf) {
    return perLeaf.map((l) => (
      l.verdict === 'covered' && !String(l.evidence || '').trim()
        ? { ...l, evidence: `three-trial-seeded evidence quote for "${l.leaf}"` }
        : l
    ))
  }

  const correctFeatureVerdicts = () => realCalibrationSet().labels.map((l) => ({ leaf: l.leaf, verdict: l.label }))
  const correctRule3Verdicts = () => realRule3Set().labels.map((l) => ({ leaf: l.leaf, verdict: l.label }))

  function seedTrial(trial, setKey, perLeaf, { raw = false } = {}) {
    const evalDir = join(runDir, 'eval')
    mkdirSync(evalDir, { recursive: true })
    writeFileSync(
      join(evalDir, `golden_oracle_calibration_replay_trial-${trial}_${setKey}_result.json`),
      JSON.stringify({ rubric_version: 'v3', per_leaf: raw ? perLeaf : withEvidence(perLeaf), dup_pairs: [] }),
      'utf8',
    )
  }

  // Seeds all six (trial x set) result files. By default every trial reproduces
  // the hand labels exactly (a perfect judge); pass perTrial to override specific
  // "<trial>-<setKey>" verdict arrays (e.g. to drop one trial's agreement).
  function seedSixResults({ perTrial = {} } = {}) {
    ;[1, 2, 3].forEach((trial) => {
      seedTrial(trial, 'feature', perTrial[`${trial}-feature`] || correctFeatureVerdicts())
      seedTrial(trial, 'rule3', perTrial[`${trial}-rule3`] || correctRule3Verdicts())
    })
  }

  // The calibration (and recall) manifests are pure functions of their inputs and
  // are rebuilt byte-identically on every scoreGoldenOracle call in these tests
  // (same runDir/featureId/plan/env throughout one test) — priming them with a
  // throwaway call, before any result/receipt fixture exists, lets a test compute
  // a receipt's manifest_sha256 against the EXACT bytes the real scoring call
  // will re-derive.
  async function primeManifests() {
    await scoreGoldenOracle({ featureId: 'BCIN-8337', planMarkdown: PLAN, runDir })
  }

  function writeCalibrationReceipt(rows) {
    const evalDir = join(runDir, 'eval')
    const manifestBytes = readFileSync(join(evalDir, 'golden_oracle_calibration_replay_manifest.json'))
    const receipt = { schema_version: 1, manifest_sha256: sha256Hex(manifestBytes), requests: rows }
    writeFileSync(join(evalDir, 'golden_oracle_calibration_dispatch_receipt.json'), JSON.stringify(receipt), 'utf8')
  }

  // One row per request id, all six sharing the SAME execution identity — the
  // healthy default every "happy path" test starts from.
  function writeMatchingCalibrationReceipt(identity = IDENTITY_A) {
    writeCalibrationReceipt(SIX_REQUEST_IDS.map((request_id) => ({ request_id, ...identity })))
  }

  function seedRecallResult(perLeaf) {
    const evalDir = join(runDir, 'eval')
    mkdirSync(evalDir, { recursive: true })
    writeFileSync(join(evalDir, 'golden_oracle_recall_result.json'), JSON.stringify({ rubric_version: 'v3', per_leaf: perLeaf, dup_pairs: [] }), 'utf8')
  }

  function writeRecallReceipt(identity) {
    const evalDir = join(runDir, 'eval')
    const manifestBytes = readFileSync(join(evalDir, 'golden_oracle_recall_manifest.json'))
    const receipt = { schema_version: 1, manifest_sha256: sha256Hex(manifestBytes), requests: [{ request_id: 'recall-main', ...identity }] }
    writeFileSync(join(evalDir, 'golden_oracle_recall_dispatch_receipt.json'), JSON.stringify(receipt), 'utf8')
  }

  async function allMissedRecallLeaves() {
    const goldenLeaves = await realGoldenLeaves()
    return goldenLeaves.map((leaf) => ({ leaf, verdict: 'missed', evidence: '' }))
  }

  it('six absent calibration results leave calibration and untrusted null (bundle v3)', async () => {
    const out = await scoreGoldenOracle({ featureId: 'BCIN-8337', planMarkdown: PLAN, runDir })

    expect(out.calibration).toBeNull()
    expect(out.untrusted).toBeNull()
    expect(out.bundle_version).toBe(3)
  })

  it('a partial set (some but not all six trial results) stays pending and never emits an aggregate', async () => {
    await primeManifests()
    seedTrial(1, 'feature', correctFeatureVerdicts())
    seedTrial(1, 'rule3', correctRule3Verdicts())
    // trials 2 and 3 stay absent

    const out = await scoreGoldenOracle({ featureId: 'BCIN-8337', planMarkdown: PLAN, runDir })

    expect(out.calibration).toBeNull()
    expect(out.untrusted).toBeNull()
  })

  it('six complete results compute three per-trial agreements and use their MINIMUM as the aggregate agreement', async () => {
    await primeManifests()
    const flippedRule3 = correctRule3Verdicts().map((v, i) => (
      i === 0 ? { ...v, verdict: v.verdict === 'covered' ? 'missed' : 'covered' } : v
    ))
    seedSixResults({ perTrial: { '3-rule3': flippedRule3 } })

    const out = await scoreGoldenOracle({ featureId: 'BCIN-8337', planMarkdown: PLAN, runDir })

    expect(out.calibration).not.toBeNull()
    const [t1, t2, t3] = out.calibration.trials
    expect([t1.trial, t2.trial, t3.trial]).toEqual([1, 2, 3])
    expect(t1.agreement).toBe(1)
    expect(t2.agreement).toBe(1)
    expect(t3.agreement).toBeLessThan(1)
    expect(out.calibration.agreement).toBe(Math.min(t1.agreement, t2.agreement, t3.agreement))
    expect(out.calibration.agreement).toBe(t3.agreement)
  })

  it('every trial passing 0.90 with ONE valid shared contract makes replay_trusted true', async () => {
    await primeManifests()
    seedSixResults()
    writeMatchingCalibrationReceipt()

    const out = await scoreGoldenOracle({ featureId: 'BCIN-8337', planMarkdown: PLAN, runDir })

    expect(out.calibration.agreement).toBe(1)
    expect(out.calibration.contract_valid).toBe(true)
    expect(out.calibration.contract_sha256).not.toBeNull()
    expect(out.calibration.trials.every((t) => t.contract_sha256 === out.calibration.contract_sha256)).toBe(true)
    expect(out.calibration.replay_trusted).toBe(true)
    expect(out.calibration.contract_errors).toEqual([])
    expect(out.bundle_version).toBe(3)
  })

  // §7: "Trial contract mismatch always makes calibration untrusted, even when
  // all agreements exceed 0.90." Every trial reproduces the labels exactly here
  // (would be 1.0 agreement each) — only the receipt's execution identity drifts
  // between trial-1-feature and trial-2-feature.
  it('provider-route (or resolved-model/settings) drift across trials invalidates the common contract even though every trial clears 0.90', async () => {
    await primeManifests()
    seedSixResults()
    writeCalibrationReceipt([
      { request_id: 'trial-1-feature', ...IDENTITY_A },
      { request_id: 'trial-1-rule3', ...IDENTITY_A },
      { request_id: 'trial-2-feature', ...IDENTITY_B }, // drift: different provider_route
      { request_id: 'trial-2-rule3', ...IDENTITY_A },
      { request_id: 'trial-3-feature', ...IDENTITY_A },
      { request_id: 'trial-3-rule3', ...IDENTITY_A },
    ])

    const out = await scoreGoldenOracle({ featureId: 'BCIN-8337', planMarkdown: PLAN, runDir })

    expect(out.calibration.trials.every((t) => t.agreement === 1)).toBe(true) // every trial itself passes
    expect(out.calibration.contract_valid).toBe(false)
    expect(out.calibration.contract_sha256).toBeNull() // trial digests do not all match
    expect(out.calibration.replay_trusted).toBe(false)
    expect(out.calibration.contract_errors.some((e) => e.includes('trial-2-feature'))).toBe(true)
  })

  it('a missing calibration dispatch receipt makes contract_valid false while trial agreement stays visible for diagnosis', async () => {
    await primeManifests()
    seedSixResults() // no receipt written at all

    const out = await scoreGoldenOracle({ featureId: 'BCIN-8337', planMarkdown: PLAN, runDir })

    expect(out.calibration.agreement).toBe(1) // readable agreement evidence is retained (§7)
    expect(out.calibration.contract_valid).toBe(false)
    expect(out.calibration.replay_trusted).toBe(false)
    expect(out.calibration.contract_errors.length).toBeGreaterThan(0)
  })

  it('after the six calibration results exist but before the main recall result exists, recall-execution fields and trust stay null while trial agreement remains visible', async () => {
    await primeManifests()
    seedSixResults()
    writeMatchingCalibrationReceipt()
    // no golden_oracle_recall_result.json written

    const out = await scoreGoldenOracle({ featureId: 'BCIN-8337', planMarkdown: PLAN, runDir })

    expect(out.calibration.agreement).toBe(1)
    expect(out.calibration.replay_trusted).toBe(true)
    expect(out.calibration.recall_execution_sha256).toBeNull()
    expect(out.calibration.recall_execution_matches).toBeNull()
    expect(out.calibration.trusted).toBeNull()
    expect(out.untrusted).toBeNull()
  })

  it('a main recall result with a MISSING dispatch receipt makes recall_execution_matches false, trusted false, and untrusted true — raw recall numbers are retained', async () => {
    await primeManifests()
    seedSixResults()
    writeMatchingCalibrationReceipt()
    const goldenLeaves = await realGoldenLeaves()
    const perLeaf = goldenLeaves.map((leaf, i) => (
      i < 3 ? { leaf, verdict: 'covered', evidence: 'judge quote' } : { leaf, verdict: 'missed', evidence: '' }
    ))
    seedRecallResult(perLeaf)
    // no golden_oracle_recall_dispatch_receipt.json written

    const out = await scoreGoldenOracle({ featureId: 'BCIN-8337', planMarkdown: PLAN, runDir })

    expect(out.calibration.replay_trusted).toBe(true)
    expect(out.calibration.recall_execution_sha256).toBeNull()
    expect(out.calibration.recall_execution_matches).toBe(false)
    expect(out.calibration.trusted).toBe(false)
    expect(out.untrusted).toBe(true)
    expect(out.recall.combined).toBeCloseTo(3 / goldenLeaves.length) // raw numbers retained, just untrusted
  })

  it('a main recall receipt whose execution identity differs from the calibration identity makes recall_execution_matches false, trusted false, and untrusted true — raw recall numbers are retained', async () => {
    await primeManifests()
    seedSixResults()
    writeMatchingCalibrationReceipt(IDENTITY_A)
    seedRecallResult(await allMissedRecallLeaves())
    writeRecallReceipt(IDENTITY_B) // mismatched vs the calibration's IDENTITY_A

    const out = await scoreGoldenOracle({ featureId: 'BCIN-8337', planMarkdown: PLAN, runDir })

    expect(out.calibration.replay_trusted).toBe(true)
    expect(out.calibration.recall_execution_sha256).not.toBeNull()
    expect(out.calibration.recall_execution_matches).toBe(false)
    expect(out.calibration.trusted).toBe(false)
    expect(out.untrusted).toBe(true)
    expect(out.recall.combined).toBe(0) // raw numbers retained, just untrusted
  })

  it('a MATCHING main recall receipt makes trusted === replay_trusted (true case)', async () => {
    await primeManifests()
    seedSixResults()
    writeMatchingCalibrationReceipt(IDENTITY_A)
    seedRecallResult(await allMissedRecallLeaves())
    writeRecallReceipt(IDENTITY_A)

    const out = await scoreGoldenOracle({ featureId: 'BCIN-8337', planMarkdown: PLAN, runDir })

    expect(out.calibration.recall_execution_matches).toBe(true)
    expect(out.calibration.trusted).toBe(out.calibration.replay_trusted)
    expect(out.calibration.trusted).toBe(true)
    expect(out.untrusted).toBe(false)
    expect(out.bundle_version).toBe(3)
  })

  it('a MATCHING main recall receipt still yields trusted === replay_trusted when replay_trusted is false (one trial below 0.90)', async () => {
    await primeManifests()
    const brokenRule3 = correctRule3Verdicts().map((v) => ({ ...v, verdict: v.verdict === 'covered' ? 'missed' : 'covered' }))
    seedSixResults({ perTrial: { '3-rule3': brokenRule3 } }) // trial 3's agreement drops well below 0.90
    writeMatchingCalibrationReceipt(IDENTITY_A) // the contract itself IS valid/consistent
    seedRecallResult(await allMissedRecallLeaves())
    writeRecallReceipt(IDENTITY_A) // matches

    const out = await scoreGoldenOracle({ featureId: 'BCIN-8337', planMarkdown: PLAN, runDir })

    expect(out.calibration.contract_valid).toBe(true)
    expect(out.calibration.trials[2].agreement).toBeLessThan(0.9)
    expect(out.calibration.replay_trusted).toBe(false)
    expect(out.calibration.recall_execution_matches).toBe(true)
    expect(out.calibration.trusted).toBe(out.calibration.replay_trusted)
    expect(out.calibration.trusted).toBe(false)
    expect(out.untrusted).toBe(true)
  })

  it('an omitted expected calibration leaf is scored as a disagreement, not pending', async () => {
    await primeManifests()
    const truncatedFeature = correctFeatureVerdicts().slice(1) // omit the first labeled leaf entirely
    seedSixResults({ perTrial: { '1-feature': truncatedFeature } })

    const out = await scoreGoldenOracle({ featureId: 'BCIN-8337', planMarkdown: PLAN, runDir })

    expect(out.calibration).not.toBeNull() // not pending — the trial-1-feature file DOES exist
    expect(out.calibration.trials[0].agreement).toBeLessThan(1) // the omitted leaf counts as a disagreement
    expect(out.calibration.trials[1].agreement).toBe(1)
    expect(out.calibration.trials[2].agreement).toBe(1)
  })

  it('fails loudly on a malformed (non-JSON) result file, regardless of the other five being absent', async () => {
    await primeManifests()
    const evalDir = join(runDir, 'eval')
    writeFileSync(join(evalDir, 'golden_oracle_calibration_replay_trial-1_feature_result.json'), 'not valid json {{{', 'utf8')

    await expect(scoreGoldenOracle({ featureId: 'BCIN-8337', planMarkdown: PLAN, runDir }))
      .rejects.toThrow(/GOLDEN_ORACLE_CALIBRATION_MALFORMED_RESULT/)
  })

  it('fails loudly on a result file missing the per_leaf array (wrong shape)', async () => {
    await primeManifests()
    const evalDir = join(runDir, 'eval')
    writeFileSync(join(evalDir, 'golden_oracle_calibration_replay_trial-1_feature_result.json'), JSON.stringify({ rubric_version: 'v3' }), 'utf8')

    await expect(scoreGoldenOracle({ featureId: 'BCIN-8337', planMarkdown: PLAN, runDir }))
      .rejects.toThrow(/GOLDEN_ORACLE_CALIBRATION_MALFORMED_RESULT/)
  })

  it('fails loudly on a duplicate leaf within one result file', async () => {
    await primeManifests()
    const oneLeaf = correctFeatureVerdicts()[0]
    seedTrial(1, 'feature', [oneLeaf, oneLeaf])

    await expect(scoreGoldenOracle({ featureId: 'BCIN-8337', planMarkdown: PLAN, runDir }))
      .rejects.toThrow(/GOLDEN_ORACLE_CALIBRATION_DUPLICATE_LEAF/)
  })

  it('fails loudly on an unknown leaf not in the expected calibration set', async () => {
    await primeManifests()
    seedTrial(1, 'feature', [{ leaf: 'Nonexistent > Leaf > Never Labeled', verdict: 'missed', evidence: '' }])

    await expect(scoreGoldenOracle({ featureId: 'BCIN-8337', planMarkdown: PLAN, runDir }))
      .rejects.toThrow(/GOLDEN_ORACLE_CALIBRATION_UNKNOWN_LEAF/)
  })

  it('fails loudly on an invalid verdict value', async () => {
    await primeManifests()
    const leaf = correctFeatureVerdicts()[0].leaf
    seedTrial(1, 'feature', [{ leaf, verdict: 'maybe', evidence: 'x' }])

    await expect(scoreGoldenOracle({ featureId: 'BCIN-8337', planMarkdown: PLAN, runDir }))
      .rejects.toThrow(/GOLDEN_ORACLE_CALIBRATION_INVALID_VERDICT/)
  })

  it('fails loudly on an evidence-less covered verdict', async () => {
    await primeManifests()
    const leaf = correctFeatureVerdicts()[0].leaf
    seedTrial(1, 'feature', [{ leaf, verdict: 'covered', evidence: '' }], { raw: true })

    await expect(scoreGoldenOracle({ featureId: 'BCIN-8337', planMarkdown: PLAN, runDir }))
      .rejects.toThrow(/GOLDEN_ORACLE_MISSING_EVIDENCE/)
  })

  // Task 6 (design §5.3): the calibration diagnostic sidecar.
  describe('calibration diagnostic sidecar (Task 6, design §5.3)', () => {
    it('writes eval/golden_oracle_calibration_diagnostic.json with the exact schema when the six results exist', async () => {
      await primeManifests()
      seedSixResults() // every trial reproduces the hand labels exactly
      writeMatchingCalibrationReceipt()

      const out = await scoreGoldenOracle({ featureId: 'BCIN-8337', planMarkdown: PLAN, runDir })

      const diagnosticPath = join(runDir, 'eval', 'golden_oracle_calibration_diagnostic.json')
      expect(out.calibrationDiagnosticPath).toBe(diagnosticPath)
      expect(existsSync(diagnosticPath)).toBe(true)

      const diagnostic = JSON.parse(readFileSync(diagnosticPath, 'utf8'))
      expect(diagnostic.schema_version).toBe(1)
      expect(diagnostic.policy_version).toBe('three-trial-all-pass-v1')
      expect(diagnostic.trials).toHaveLength(3)
      const expectedLeafCount = realCalibrationSet().labels.length + realRule3Set().labels.length
      expect(diagnostic.leaves).toHaveLength(expectedLeafCount)
      expect(diagnostic.leaves.every((l) => l.per_trial.length === 3)).toBe(true)
      // seedSixResults reproduces every hand label exactly -> every leaf agrees.
      expect(diagnostic.leaves.every((l) => l.aggregate_class === 'agreement')).toBe(true)
      expect(diagnostic.aggregate_counts.agreement).toBe(expectedLeafCount)
      expect(diagnostic.contract_sha256).toBe(out.calibration.contract_sha256)
    })

    it('still writes a diagnostic classifying the malformed file even though the overall call still rejects (mechanical failures must survive their own diagnosis)', async () => {
      await primeManifests()
      seedSixResults() // all six files exist and are well-formed...
      const evalDir = join(runDir, 'eval')
      // ...except trial-1/feature, overwritten with unparseable content. Every
      // OTHER (trial, set) file still exists, so this is NOT the "absent" partial
      // case (design §5.3) — an aggregate must still be emitted.
      writeFileSync(join(evalDir, 'golden_oracle_calibration_replay_trial-1_feature_result.json'), 'not valid json {{{', 'utf8')

      await expect(scoreGoldenOracle({ featureId: 'BCIN-8337', planMarkdown: PLAN, runDir }))
        .rejects.toThrow(/GOLDEN_ORACLE_CALIBRATION_MALFORMED_RESULT/)

      const diagnosticPath = join(evalDir, 'golden_oracle_calibration_diagnostic.json')
      expect(existsSync(diagnosticPath)).toBe(true)
      const diagnostic = JSON.parse(readFileSync(diagnosticPath, 'utf8'))
      const affectedLeaf = diagnostic.leaves.find((l) => l.leaf === correctFeatureVerdicts()[0].leaf)
      expect(affectedLeaf.per_trial[0]).toMatchObject({ trial: 1, class: 'malformed_result_file' })
      // The file EXISTS (just malformed), so this is not the "absent" partial
      // case — an aggregate is still emitted (design §5.3 precedence 1).
      expect(diagnostic.aggregate_counts).not.toBeNull()
      expect(affectedLeaf.aggregate_class).toBe('malformed_result_file')
    })

    it('computing/writing the diagnostic never changes any bundle trust field — identical to calling the un-diagnosed scorer directly', async () => {
      await primeManifests()
      seedSixResults()
      writeMatchingCalibrationReceipt(IDENTITY_A)
      seedRecallResult(await allMissedRecallLeaves())
      writeRecallReceipt(IDENTITY_A)

      const wired = await scoreGoldenOracle({ featureId: 'BCIN-8337', planMarkdown: PLAN, runDir })
      expect(existsSync(join(runDir, 'eval', 'golden_oracle_calibration_diagnostic.json'))).toBe(true)

      // Bypass the diagnostic path entirely — rebuild the SAME calibration
      // bundle via the raw scorer directly, from the identical on-disk fixtures
      // scoreGoldenOracle just used.
      const calibrationSets = await loadCalibrationReplaySets('BCIN-8337')
      const rubricTemplate = readFileSync(RUBRIC_PATH, 'utf8')
      const replay = await buildCalibrationReplayManifest({
        runDir, rubricVersion: wired.rubric_version, judgeModel: wired.judge_model_id, rubricTemplate, calibrationSets,
      })
      const direct = await scoreThreeTrialCalibration({
        calibrationSets, replay, rubricTemplate, rubricVersion: wired.rubric_version,
        recallResultExists: true,
        recallManifestPath: wired.recallManifestPath,
        recallDispatchReceiptPath: join(runDir, 'eval', 'golden_oracle_recall_dispatch_receipt.json'),
      })

      expect(wired.calibration).toEqual(direct.calibration)
      expect(wired.untrusted).toBe(direct.untrusted)
    })
  })
})

describe('scoreGoldenOracle — split recall (item 004: AC6/7/8)', () => {
  let runDir
  let savedBridge
  const ALL10 = 'Integer; Long; Float; Double; Big Decimal; Date; DateTime; Time; Text; HTML'
  const ROWS_DECL = `        - Iterates: metric-data-type-rows = ${ALL10}`

  beforeEach(() => {
    runDir = mkdtempSync(join(tmpdir(), 'golden-oracle-split-'))
    savedBridge = process.env.LLM_GRADER_BRIDGE
    delete process.env.LLM_GRADER_BRIDGE // manifest mode
  })
  afterEach(() => {
    rmSync(runDir, { recursive: true, force: true })
    if (savedBridge === undefined) delete process.env.LLM_GRADER_BRIDGE
    else process.env.LLM_GRADER_BRIDGE = savedBridge
  })

  function seedResidualJudge(residualLeaves) {
    const evalDir = join(runDir, 'eval')
    mkdirSync(evalDir, { recursive: true })
    writeFileSync(join(evalDir, 'golden_oracle_recall_result.json'),
      JSON.stringify({
        rubric_version: 'v3',
        per_leaf: residualLeaves.map((leaf) => ({ leaf, verdict: 'missed', evidence: '' })),
        dup_pairs: [],
      }), 'utf8')
  }

  // The rubric's fixed "## Inputs" documentation (pre-existing, not an item-004
  // addition) illustrates path-qualified DISTINCTNESS with the literal example
  // "Sort Rows > metric data type > Integer" vs "Sort Columns > Sort by metric >
  // metric data type > Integer" (goldenOracle.md line 11) — so a raw substring
  // search over the WHOLE task can never assert this leaf's absence regardless of
  // filtering. Scope the check to the actual {{golden_leaves}} JSON payload
  // (the segment between "GOLDEN_LEAVES: " and " — each entry") instead.
  function goldenLeavesInTask(task) {
    const start = task.indexOf('GOLDEN_LEAVES: ') + 'GOLDEN_LEAVES: '.length
    const end = task.indexOf(' — each entry', start)
    return JSON.parse(task.slice(start, end))
  }

  // AC6: the judge gets residual only; perLeaf is the union; recall over full golden.
  it('AC6: the recall manifest excludes deterministically credited leaves; perLeaf unions them back', async () => {
    const goldenLeaves = await realGoldenLeaves()
    const residual = goldenLeaves.filter((l) => !l.startsWith('Sort Rows > metric data type >'))
    seedResidualJudge(residual)

    const out = await scoreGoldenOracle({ featureId: 'BCIN-8337', planMarkdown: ROWS_DECL, runDir })

    expect(out.deterministicCredits).toHaveLength(10)
    const task = JSON.parse(readFileSync(join(runDir, 'eval', 'golden_oracle_recall_manifest.json'), 'utf8'))
      .requests[0].openclaw.args.task
    const manifestGoldenLeaves = goldenLeavesInTask(task)
    expect(manifestGoldenLeaves).not.toContain('Sort Rows > metric data type > Integer') // credited -> filtered out
    expect(manifestGoldenLeaves).toContain('Sort Columns [F] > Sort by metric > metric data type > Integer') // residual kept
    expect(out.perLeaf).toHaveLength(goldenLeaves.length) // 10 credits + 86 residual verdicts
    expect(out.recall.total_golden_leaves).toBe(goldenLeaves.length)
  })

  // AC4 (wiring half): REPEATED_BRANCHES data list is carried, token never survives.
  it('AC4: the recall manifest task carries the REPEATED_BRANCHES data list', async () => {
    const goldenLeaves = await realGoldenLeaves()
    seedResidualJudge(goldenLeaves)
    await scoreGoldenOracle({ featureId: 'BCIN-8337', planMarkdown: PLAN, runDir })
    const task = JSON.parse(readFileSync(join(runDir, 'eval', 'golden_oracle_recall_manifest.json'), 'utf8'))
      .requests[0].openclaw.args.task
    expect(task).toContain('REPEATED_BRANCHES:')
    expect(task).toContain('metric data type')
    expect(task).toContain('multi form')
    expect(task).not.toContain('{{repeated_branches}}')
  })

  // AC7: split reporting + version bump; pending bundle populates deterministic only.
  // Task 5 (design §5.2): bundle_version bumped to 3 for the three-trial
  // calibration contract — the recall split shape itself is unchanged.
  it('AC7: the completed bundle carries bundle_version 3, all 7 recall keys, and deterministicCredits[]', async () => {
    const goldenLeaves = await realGoldenLeaves()
    const residual = goldenLeaves.filter((l) => !l.startsWith('Sort Rows > metric data type >'))
    seedResidualJudge(residual)

    const out = await scoreGoldenOracle({ featureId: 'BCIN-8337', planMarkdown: ROWS_DECL, runDir })

    expect(out.bundle_version).toBe(3)
    expect(Object.keys(out.recall).sort()).toEqual([
      'combined', 'deterministic', 'deterministic_covered', 'judge', 'judge_covered', 'residual_count', 'total_golden_leaves',
    ])
    expect(out.recall.deterministic_covered).toBe(10)
    expect(out.recall.judge_covered).toBe(0)
    expect(out.recall.combined).toBeCloseTo(10 / goldenLeaves.length)
    expect(Array.isArray(out.deterministicCredits)).toBe(true)
    expect(out.deterministicCredits[0].credited_by).toBe('declaration-expansion')
  })

  it('AC7: the PENDING bundle populates recall.deterministic while judge/combined stay null', async () => {
    const goldenLeaves = await realGoldenLeaves()
    // no judge result seeded -> pending
    const out = await scoreGoldenOracle({ featureId: 'BCIN-8337', planMarkdown: ROWS_DECL, runDir })
    expect(out.bundle_version).toBe(3)
    expect(out.recall.deterministic_covered).toBe(10)
    expect(out.recall.deterministic).toBeCloseTo(10 / goldenLeaves.length)
    expect(out.recall.judge).toBeNull()
    expect(out.recall.combined).toBeNull()
    expect(out.deterministicCredits).toHaveLength(10)
  })

  // Fix round 1 finding 4: a malformed Iterates line must be accounted in the
  // bundle (distinguishable from "no declarations") and warned about.
  it('finding 4: malformed Iterates lines are recorded in the bundle and warned about', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const plan = `${ROWS_DECL}\n        - Iterates: metric-data-type-columns Integer` // near-miss: missing =
      const out = await scoreGoldenOracle({ featureId: 'BCIN-8337', planMarkdown: plan, runDir }) // pending path
      expect(out.iteratesAccounting).toEqual({
        iterates_lines_seen: 2,
        parsed: 1,
        rejected: ['- Iterates: metric-data-type-columns Integer'],
      })
      expect(out.recall.deterministic_covered).toBe(10) // the well-formed line still credits
      expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('GOLDEN_ORACLE_REJECTED_ITERATES_LINES'))
    } finally {
      warnSpy.mockRestore()
    }
  })

  // Fix round 1 finding 3: a stray judge verdict outside the residual manifest
  // (e.g. the judge echoing the rubric's own Inputs example leaf) is dropped,
  // recorded in the bundle, warned about, and never double-counts in combined.
  it('finding 3: a stray out-of-residual judge verdict is dropped, recorded, and never double-counts', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const goldenLeaves = await realGoldenLeaves()
      const residual = goldenLeaves.filter((l) => !l.startsWith('Sort Rows > metric data type >'))
      const evalDir = join(runDir, 'eval')
      mkdirSync(evalDir, { recursive: true })
      writeFileSync(join(evalDir, 'golden_oracle_recall_result.json'), JSON.stringify({
        rubric_version: 'v3',
        per_leaf: [
          ...residual.map((leaf) => ({ leaf, verdict: 'missed', evidence: '' })),
          // credited by ROWS_DECL -> excluded from the residual -> stray echo
          { leaf: 'Sort Rows > metric data type > Integer', verdict: 'covered', evidence: 'stray echo of the rubric example' },
        ],
        dup_pairs: [],
      }), 'utf8')

      const out = await scoreGoldenOracle({ featureId: 'BCIN-8337', planMarkdown: ROWS_DECL, runDir })

      expect(out.recall.deterministic_covered).toBe(10)
      expect(out.recall.judge_covered).toBe(0) // the stray covered verdict must NOT count
      expect(out.recall.combined).toBeCloseTo(10 / goldenLeaves.length)
      expect(out.droppedJudgeVerdicts).toEqual({ count: 1, leaves: ['Sort Rows > metric data type > Integer'] })
      expect(out.perLeaf).toHaveLength(goldenLeaves.length) // no double-count in the union
      expect(out.leafCountMismatch).toBe(false) // kept verdicts === residual count
      expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('GOLDEN_ORACLE_OUT_OF_RESIDUAL_VERDICTS'))
    } finally {
      warnSpy.mockRestore()
    }
  })

  // Fix round 1 finding 1: leafCountMismatch is surfaced loudly (console.error),
  // not just written into the bundle.
  it('surfaces leafCountMismatch via console.error when the judge under-returns (finding 1)', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const goldenLeaves = await realGoldenLeaves()
      seedResidualJudge(goldenLeaves.slice(1)) // zero-credit plan; judge omits one residual leaf
      const out = await scoreGoldenOracle({ featureId: 'BCIN-8337', planMarkdown: PLAN, runDir })
      expect(out.leafCountMismatch).toBe(true)
      expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('GOLDEN_ORACLE_LEAF_COUNT_MISMATCH'))
    } finally {
      errSpy.mockRestore()
    }
  })

  // AC8: backward compatibility — zero-credit plan reproduces the pre-004 judge-only
  // number as recall.combined and sends a byte-identical full-golden manifest.
  it('AC8: a zero-Iterates/zero-header plan reproduces the pre-004 scalar recall and a full-golden manifest', async () => {
    const goldenLeaves = await realGoldenLeaves()
    const evalDir = join(runDir, 'eval')
    mkdirSync(evalDir, { recursive: true })
    // 3 covered over the FULL golden -> pre-004 scalar recall would be 3/96.
    writeFileSync(join(evalDir, 'golden_oracle_recall_result.json'), JSON.stringify({
      rubric_version: 'v3',
      per_leaf: goldenLeaves.map((leaf, i) => (i < 3
        ? { leaf, verdict: 'covered', evidence: 'judge quote' }
        : { leaf, verdict: 'missed', evidence: '' })),
      dup_pairs: [],
    }), 'utf8')

    const out = await scoreGoldenOracle({ featureId: 'BCIN-8337', planMarkdown: PLAN, runDir })

    expect(out.deterministicCredits).toEqual([])
    expect(out.recall.deterministic).toBe(0)
    expect(out.recall.combined).toBeCloseTo(3 / goldenLeaves.length)
    expect(out.recall.combined).toBe(out.recall.judge) // no deterministic leg -> combined === judge
    expect(out.leafCountMismatch).toBe(false)          // residual === full golden, 96 verdicts
    // {{golden_leaves}} byte-identical: the residual serialization equals the full golden's.
    const task = JSON.parse(readFileSync(join(evalDir, 'golden_oracle_recall_manifest.json'), 'utf8'))
      .requests[0].openclaw.args.task
    expect(task).toContain(JSON.stringify(goldenLeaves))
  })
})

// Task 6.4 fix round: reconciliation invariants pinned against the REAL production
// pipeline (no reimplementation) — the exact defects the CRITICAL/IMPORTANT findings
// flagged (147 flattened bullets w/ 36 duplicate strings; "compact" never matching the
// rendered "compact [S]") must stay fixed.
describe('golden-leaf reconciliation invariants (Task 6.4 fix round)', () => {
  it('pins the TRUE terminal-leaf count for the real BCIN-8337 golden at 96 (Task 6.3 hand count via content.json)', async () => {
    const leaves = await loadGoldenLeaves('BCIN-8337')
    expect(leaves.length).toBe(96)
  })

  it('has zero duplicate path-qualified leaf keys, even though several basenames repeat under different ancestors', async () => {
    const leaves = await loadGoldenLeaves('BCIN-8337')
    expect(new Set(leaves).size).toBe(leaves.length)
  })

  it('every calibration row leaf (except the negative control) exists in the qualified golden-leaf universe', async () => {
    const leaves = new Set(await loadGoldenLeaves('BCIN-8337'))
    const calibration = realCalibrationSet()
    const realRows = calibration.labels.filter((l) => !l.leaf.includes('unrelated marketing dashboard'))
    const missingFromUniverse = realRows.filter((l) => !leaves.has(l.leaf))
    expect(missingFromUniverse).toEqual([])
  })

  it('the "compact" calibration row is the real rendered form "compact [S]", not the bare basename', async () => {
    const leaves = await loadGoldenLeaves('BCIN-8337')
    const compactLeaf = leaves.find((l) => l.endsWith('compact [S]'))
    expect(compactLeaf).toBe('Xfunc > Outline > compact [S]')
    const calibration = realCalibrationSet()
    expect(calibration.labels.some((l) => l.leaf === compactLeaf)).toBe(true)
    expect(calibration.labels.some((l) => l.leaf === 'compact')).toBe(false)
  })
})

describe('run-eval.mjs --golden-oracle <KEY> CLI entry point', () => {
  let runDir

  afterEach(() => {
    if (runDir) rmSync(runDir, { recursive: true, force: true })
  })

  it('writes eval/golden_oracle_<KEY>.json under LLM_GRADER_BRIDGE=stub', () => {
    runDir = mkdtempSync(join(tmpdir(), 'golden-oracle-cli-'))
    mkdirSync(join(runDir, 'drafts'), { recursive: true })
    writeFileSync(join(runDir, 'drafts', 'qa_plan_phase6_r1.md'), PLAN, 'utf8')

    const result = spawnSync(
      process.execPath,
      [RUN_EVAL, '--golden-oracle', 'BCIN-8337', '--run-dir', runDir],
      { timeout: NODE_TIMEOUT_MS, cwd: SKILL_ROOT, encoding: 'utf8', env: { ...process.env, LLM_GRADER_BRIDGE: 'stub' } },
    )

    expect(result.status).toBe(0)
    const outPath = join(runDir, 'eval', 'golden_oracle_BCIN-8337.json')
    expect(existsSync(outPath)).toBe(true)
    const written = JSON.parse(readFileSync(outPath, 'utf8'))
    expect(written.size.scenarioCount).toBe(2)
    expect(written.recall.judge).toBeNull()
    expect(written.rubric_version).toBe('v3')
  })

  it('requires --run-dir', () => {
    const result = spawnSync(
      process.execPath,
      [RUN_EVAL, '--golden-oracle', 'BCIN-8337'],
      { timeout: NODE_TIMEOUT_MS, cwd: SKILL_ROOT, encoding: 'utf8', env: { ...process.env, LLM_GRADER_BRIDGE: 'stub' } },
    )
    expect(result.status).toBe(1)
    expect(result.stderr).toMatch(/--golden-oracle requires --run-dir/)
  })
})
