// Task 6.4: wiring scoreGoldenOracle into the eval harness. LLM_GRADER_BRIDGE=stub
// is the headless-safe default (grounding fact 11) — every test that doesn't
// explicitly pre-seed a judge result runs under stub mode so no live judge call
// is ever attempted here.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { scoreGoldenOracle, loadGoldenLeaves } from '../lib/goldenOracle.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const SKILL_ROOT = resolve(__dirname, '..', '..', '..') // skills/qa-plan-orchestrator
const GOLDENS_DIR = resolve(__dirname, '..', 'goldens')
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
    expect(out.recall).toBeNull()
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

  // A real judge always quotes evidence for a 'covered' verdict (the rubric requires
  // it); 'missed' verdicts are exempt (evidence is optional there). Backfilling here
  // keeps every legitimate-path replay test honest against the evidence-enforcement
  // invariant (assertLeafHasEvidence) that scoreCalibrationReplay now applies, same
  // as the main-recall path already did.
  function withEvidence(perLeaf) {
    return perLeaf.map((l) => (
      l.verdict === 'covered' && !String(l.evidence || '').trim()
        ? { ...l, evidence: `replay-seeded evidence quote for "${l.leaf}"` }
        : l
    ))
  }

  function seedReplayResults({ featurePerLeaf, rule3PerLeaf }) {
    const evalDir = join(runDir, 'eval')
    mkdirSync(evalDir, { recursive: true })
    writeFileSync(join(evalDir, 'golden_oracle_calibration_replay_feature_result.json'),
      JSON.stringify({ rubric_version: 'v3', per_leaf: withEvidence(featurePerLeaf), dup_pairs: [] }), 'utf8')
    writeFileSync(join(evalDir, 'golden_oracle_calibration_replay_rule3_result.json'),
      JSON.stringify({ rubric_version: 'v3', per_leaf: withEvidence(rule3PerLeaf), dup_pairs: [] }), 'utf8')
  }

  // Seeds the replay results RAW — no evidence backfill — for the negative test
  // below that asserts an evidence-less 'covered' replay verdict throws.
  function seedReplayResultsRaw({ featurePerLeaf, rule3PerLeaf }) {
    const evalDir = join(runDir, 'eval')
    mkdirSync(evalDir, { recursive: true })
    writeFileSync(join(evalDir, 'golden_oracle_calibration_replay_feature_result.json'),
      JSON.stringify({ rubric_version: 'v3', per_leaf: featurePerLeaf, dup_pairs: [] }), 'utf8')
    writeFileSync(join(evalDir, 'golden_oracle_calibration_replay_rule3_result.json'),
      JSON.stringify({ rubric_version: 'v3', per_leaf: rule3PerLeaf, dup_pairs: [] }), 'utf8')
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
    expect(out.recall).toBeCloseTo(1 / goldenLeaves.length)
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
    expect(out.recall).toBe(0)
  })

  // AC 11: untrusted is sourced from the SEPARATE replay, not parsed.perLeaf.
  // A perfect, valid main-recall result plus a failing replay ⇒ untrusted: true.
  it('taints untrusted from the replay even with a valid main-recall result present', async () => {
    const feature = realCalibrationSet()
    const rule3 = realRule3Set()
    const goldenLeaves = await loadGoldenLeaves('BCIN-8337')
    seedJudgeResult({
      rubric_version: 'v3',
      per_leaf: goldenLeaves.map((leaf) => ({ leaf, verdict: 'missed', evidence: '' })),
      dup_pairs: [],
    })
    seedReplayResults({
      featurePerLeaf: feature.labels.map((l) => ({ leaf: l.leaf, verdict: l.label === 'covered' ? 'missed' : 'covered' })),
      rule3PerLeaf: rule3.labels.map((l) => ({ leaf: l.leaf, verdict: l.label === 'covered' ? 'missed' : 'covered' })),
    })

    const out = await scoreGoldenOracle({ featureId: 'BCIN-8337', planMarkdown: PLAN, runDir })

    // Every replay verdict is the exact inverse of its own label, so the union
    // agreement is deterministically 0/24 (19 feature + 5 rule3 labels) under the
    // NEW replay-sourced calibration. Drift-check finding: the OLD
    // main-recall-derived calibration (judgeAgreement(parsed.perLeaf,
    // featureLabels) against the all-'missed' main-recall seed above) lands at
    // agreement ≈0.737 (14/19) — also `< 0.9`, so a mere threshold assertion
    // can't tell the two architectures apart. Asserting the exact value can.
    expect(out.calibration.agreement).toBe(0)
    expect(out.calibration.trusted).toBe(false)
    expect(out.untrusted).toBe(true)
    expect(out.recall).toBe(0) // main-recall result was valid + present, not pending
  })

  it('trusts the bundle when the replay reproduces every union label (feature + rule-3)', async () => {
    const feature = realCalibrationSet()
    const rule3 = realRule3Set()
    seedReplayResults({
      featurePerLeaf: feature.labels.map((l) => ({ leaf: l.leaf, verdict: l.label })),
      rule3PerLeaf: rule3.labels.map((l) => ({ leaf: l.leaf, verdict: l.label })),
    })

    const out = await scoreGoldenOracle({ featureId: 'BCIN-8337', planMarkdown: PLAN, runDir })

    expect(out.calibration.agreement).toBe(1)
    expect(out.calibration.trusted).toBe(true)
    expect(out.untrusted).toBe(false)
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
  it('calibration is unchanged when the current plan changes but the pinned snapshot does not', async () => {
    const feature = realCalibrationSet()
    const rule3 = realRule3Set()
    seedReplayResults({
      featurePerLeaf: feature.labels.map((l) => ({ leaf: l.leaf, verdict: l.label })),
      rule3PerLeaf: rule3.labels.map((l) => ({ leaf: l.leaf, verdict: l.label })),
    })
    const outA = await scoreGoldenOracle({ featureId: 'BCIN-8337', planMarkdown: '* <P1> plan A', runDir })
    const outB = await scoreGoldenOracle({ featureId: 'BCIN-8337', planMarkdown: '* <P1> totally different plan B', runDir })

    // Every seeded replay verdict matches its own label exactly, so the NEW
    // replay-sourced calibration is a concrete, real object: agreement 1/1,
    // trusted. Pin that concrete value (not just A===B) — the OLD code never
    // seeds a main-recall result in this test, so its calibration is `null` for
    // BOTH plan variants (`null === null` passes trivially without proving the
    // replay is what's driving the value). Asserting non-null + the exact
    // object fails against old code while still passing new-code A===B.
    expect(outA.calibration).toEqual({ agreement: 1, trusted: true })
    expect(outA.untrusted).toBe(false)
    expect(outB.calibration).toEqual(outA.calibration)
    expect(outB.untrusted).toBe(outA.untrusted)
  })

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

  // PR-review blocker fix: scoreCalibrationReplay must enforce the SAME evidence
  // invariant the main-recall path enforces above — an evidence-less 'covered'
  // replay verdict is an untrustworthy judge output that must never be silently
  // folded into the agreement score (it previously bypassed parseJudgeVerdicts /
  // assertLeafHasEvidence entirely, letting a hallucinating judge pass the trust
  // gate). No main-recall result is seeded here — the throw must surface from the
  // replay path alone, before the pending-bundle branch is ever reached.
  it('lets GOLDEN_ORACLE_MISSING_EVIDENCE surface from an evidence-less covered REPLAY verdict', async () => {
    seedReplayResultsRaw({
      featurePerLeaf: [{ leaf: 'Sort Rows > objects type > attribute > multi-form', verdict: 'covered', evidence: '' }],
      rule3PerLeaf: [{ leaf: 'Chart Rendering > chart type > Bar', verdict: 'missed', evidence: '' }],
    })

    await expect(scoreGoldenOracle({ featureId: 'BCIN-8337', planMarkdown: PLAN, runDir }))
      .rejects.toThrow(/GOLDEN_ORACLE_MISSING_EVIDENCE/)
  })

  it('stays pending when manifest mode has no judge result written yet', async () => {
    const out = await scoreGoldenOracle({ featureId: 'BCIN-8337', planMarkdown: PLAN, runDir })
    expect(out.recall).toBeNull()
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
    expect(out.recall).toBeCloseTo(1 / goldenLeaves.length)
    expect(out.perLeaf[0].leaf).toBe(goldenLeaves[0])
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
      { cwd: SKILL_ROOT, encoding: 'utf8', env: { ...process.env, LLM_GRADER_BRIDGE: 'stub' } },
    )

    expect(result.status).toBe(0)
    const outPath = join(runDir, 'eval', 'golden_oracle_BCIN-8337.json')
    expect(existsSync(outPath)).toBe(true)
    const written = JSON.parse(readFileSync(outPath, 'utf8'))
    expect(written.size.scenarioCount).toBe(2)
    expect(written.recall).toBeNull()
    expect(written.rubric_version).toBe('v3')
  })

  it('requires --run-dir', () => {
    const result = spawnSync(
      process.execPath,
      [RUN_EVAL, '--golden-oracle', 'BCIN-8337'],
      { cwd: SKILL_ROOT, encoding: 'utf8', env: { ...process.env, LLM_GRADER_BRIDGE: 'stub' } },
    )
    expect(result.status).toBe(1)
    expect(result.stderr).toMatch(/--golden-oracle requires --run-dir/)
  })
})
