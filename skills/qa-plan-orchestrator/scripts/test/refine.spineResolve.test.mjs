// Task 5.5b (plan amendment 2026-07-12): --refine re-resolves the coverage spine on
// new evidence (spec §5 step 2). Subprocess smoke coverage for the qa-spine-resolver
// dispatch leg runRefine now runs BEFORE the diff-agent leg, whenever a prior
// coverage_spine.json exists to refresh. Reuses runPhase2_5.mjs's dispatch/resume
// machinery (runSingleAgent, agentName qa-spine-resolver, validateSpineShape schema
// validation) and coverageSpine.mjs's mergeOperatorOverrides calling contract (the
// FULL accumulated operator_overrides carried forward, not a delta).
import { describe, it, expect, afterEach } from 'vitest'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { resolveDecisionContext, buildCapabilityLifecycleFingerprint } from '../lib/featureRouting/decisionContext.mjs'
import { hashCapabilityReference } from '../lib/featureRouting/referenceHashing.mjs'
import { NODE_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'

// Issue #365: resolve the module-under-test relative to THIS test file, not the
// CWD — otherwise running from the skill dir doubled the path and every
// subprocess silently exercised a nonexistent binary.
const REFINE_BIN = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'lib', 'refine.mjs')
const FEATURE_ID = 'BCIN-9420'

const BASELINE_PLAN = [
  'Plan',
  '- Cat',
  '    - Sub',
  '        - <P1> Existing scenario A',
  '            - Applies to: Library-Report/authoring',
  '                - Open the report editor and save scenario A.',
  '                    - The saved report retains scenario A configuration.',
].join('\n')

const STALE_SPINE = {
  feature_key: FEATURE_ID,
  dimensions: [{ id: 'metric-data-type', values: ['Integer', 'Decimal'], source: 'kb:x', status: 'confirmed' }],
  platform_matrix: [{ token: 'Library-Report', modes: ['authoring'], def: 'd' }],
  operator_overrides: {
    added: [{ token: 'Workstation-Report', modes: ['authoring'], def: 'legacy desktop report' }],
    excluded: [],
  },
}

const FRESH_RESOLVED_SPINE = {
  feature_key: FEATURE_ID,
  dimensions: [
    { id: 'metric-data-type', values: ['Integer', 'Decimal', 'HTML'], source: 'kb:x', status: 'confirmed' },
    { id: 'sort-reset-flow', values: ['enabled', 'disabled'], source: 'context/figma_capture_late', status: 'confirmed' },
  ],
  platform_matrix: [{ token: 'Library-Report', modes: ['authoring'], def: 'd' }],
}

function hashOf(content) {
  return createHash('sha256').update(Buffer.from(content)).digest('hex')
}

function writeEmptyClarificationClaims(runDir) {
  mkdirSync(join(runDir, 'clarification'), { recursive: true })
  writeFileSync(join(runDir, 'clarification', 'candidate_claims.json'), '[]\n')
}

function seedRunDir(FID) {
  const runDir = mkdtempSync(join(tmpdir(), 'qpo-refine-spine-'))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeEmptyClarificationClaims(runDir)
  const jiraContent = '# Jira Issue\n\nsummary'
  writeFileSync(join(runDir, 'context', `jira_issue_${FID}.md`), jiraContent)
  writeFileSync(join(runDir, 'context', `figma_capture_late_${FID}.md`), 'late figma capture: introduces a new sort-reset flow')
  writeFileSync(join(runDir, 'qa_plan_final.md'), BASELINE_PLAN)
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: FID, feature_type: 'parity-port', legacy_reference: 'Workstation', capability_applicability: 'not-applicable' }, null, 2))
  writeFileSync(join(runDir, 'coverage_spine.json'), JSON.stringify(STALE_SPINE, null, 2))
  // Prior manifest only knows about the jira file — the figma capture is new evidence.
  writeFileSync(
    join(runDir, 'refine_evidence_manifest.json'),
    JSON.stringify({ hashes: { [`context/jira_issue_${FID}.md`]: hashOf(jiraContent), 'coverage_spine.json': hashOf(JSON.stringify(STALE_SPINE, null, 2)) } }, null, 2),
  )
  return runDir
}

// envOverrides (ADR 0025 addition): every test in this file already supplies
// a complete decision via task.json's feature_type/legacy_reference (self-
// heals to capability_applicability=required, satisfied since legacy_reference
// is non-empty) — the shared isolated FQPO_PARITY_MAP_DIR set by
// test-setup/parity-map-isolation.mjs is enough for those. The one test that
// needs a REAL capability_matrix association (the BCIN-8337 "unreachable ->
// used" case below) passes its own isolated dir here instead.
// FQPO_ENABLE_CAPABILITY_FETCH: '0' is explicit here (Task 4: the
// capability-fetch lane is ON by default). Most fixtures in this file declare
// capability_applicability: 'not-applicable' and never reach the capability
// lane at all, but the BCIN-8337 "unreachable -> used" case below sets
// capability_applicability: 'required' via its own FQPO_PARITY_MAP_DIR, and
// resolveCapabilityFetchConfluenceConfig runs unconditionally at the refine
// entry point for any `required` decision — leaving this unset would read
// real ~/.confluence-cli/config.json credentials on this machine.
// test-setup/capability-fetch-isolation.mjs already defaults process.env to
// '0' for this subprocess spawn (it spreads `...process.env`), but this
// repeats it explicitly for legibility.
function run(runDir, featureId = FEATURE_ID, envOverrides = {}) {
  return spawnSync(process.execPath, [REFINE_BIN, featureId, runDir], {
    timeout: NODE_TIMEOUT_MS,
    encoding: 'utf8',
    env: { ...process.env, SPAWN_BRIDGE: 'orchestrator', FQPO_ENABLE_CAPABILITY_FETCH: '0', ...envOverrides },
  })
}

// S10 finding #3 gave --refine phase7's post-finalization wiki hook, so a round
// reaching REFINE_APPLIED now really does collect this run's output into
// <knowledge>/raw/. Tests that get that far opt into a throwaway knowledge base.
// Deliberately NOT a default in run() above: the capability-evidence tests in
// this file read REAL articles out of the repo's knowledge base, and an empty
// KNOWLEDGE_DIR makes their spine legitimately go stale.
const throwawayKnowledgeDir = () => ({ KNOWLEDGE_DIR: mkdtempSync(join(tmpdir(), 'refine-spine-kb-')) })

describe('runRefine — spine-resolver dispatch leg (Task 5.5b, spec §5 step 2)', () => {
  let runDir

  afterEach(() => {
    if (runDir) {
      rmSync(runDir, { recursive: true, force: true })
      runDir = undefined
    }
  })

  it('dispatches a qa-spine-resolver manifest leg BEFORE the diff-agent leg when a prior spine exists and new evidence arrived', () => {
    runDir = seedRunDir(FEATURE_ID)

    const result = run(runDir)

    expect(result.status, `stdout:\n${result.stdout}\nstderr:\n${result.stderr}`).toBe(0)
    expect(result.stdout).toMatch(/^SPAWN_MANIFEST:/m)
    const manifestPath = result.stdout.match(/^SPAWN_MANIFEST:\s*(.+)$/m)[1].trim()
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    expect(manifest.requests[0].dispatch.agentName).toBe('qa-spine-resolver')

    // The diff-agent leg must never have been reached in this same invocation — no
    // qa-refine-diff manifest exists anywhere in runDir.
    const entries = readdirSync(runDir)
    const diffManifests = entries.filter((f) => /^\.orch-.*manifest\.json$/.test(f)).map((f) => JSON.parse(readFileSync(join(runDir, f), 'utf8')))
    expect(diffManifests.every((m) => m.requests[0].dispatch.agentName !== 'qa-refine-diff')).toBe(true)
    expect(existsSync(join(runDir, 'refine_dispositions.json'))).toBe(false)

    // The stale spine is untouched — resolution has not landed yet.
    expect(JSON.parse(readFileSync(join(runDir, 'coverage_spine.json'), 'utf8'))).toEqual(STALE_SPINE)
  })

  it('on resume with a refreshed spine present: merges operator_overrides forward, does NOT print REFINE_SPINE_STALE, and the diff-agent leg it dispatches next reads the refreshed spine', () => {
    runDir = seedRunDir(FEATURE_ID)
    // Simulate a completed qa-spine-resolver dispatch (as if the outer orchestrator
    // ran the agent and resumed --refine).
    writeFileSync(join(runDir, 'refine_spine_resolution.json'), JSON.stringify(FRESH_RESOLVED_SPINE, null, 2))

    const result = run(runDir)

    expect(result.status, `stdout:\n${result.stdout}\nstderr:\n${result.stderr}`).toBe(0)
    expect(result.stdout).not.toMatch(/REFINE_SPINE_STALE/)
    // No dispositions yet -> the diff-agent leg dispatches next, in the SAME invocation
    // (the resolver leg resolved synchronously this round, no spawn needed for it).
    expect(result.stdout).toMatch(/^SPAWN_MANIFEST:/m)
    const manifestPath = result.stdout.match(/^SPAWN_MANIFEST:\s*(.+)$/m)[1].trim()
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    expect(manifest.requests[0].dispatch.agentName).toBe('qa-refine-diff')
    // The diff agent's prompt names coverage_spine.json as an input — by now that file
    // holds the REFRESHED content, so its inputs "reference the refreshed spine".
    expect(manifest.requests[0].dispatch.args.task).toContain(join(runDir, 'coverage_spine.json'))
    // Fix round 1, Finding 1: the prompt's annotation must say so too, not just point at
    // the path — a refreshed spine gets the "re-resolved" annotation, never the stale one.
    expect(manifest.requests[0].dispatch.args.task).toMatch(/re-resolved against this round's new evidence/)
    expect(manifest.requests[0].dispatch.args.task).not.toMatch(/NOT re-resolved this round/)

    const onDisk = JSON.parse(readFileSync(join(runDir, 'coverage_spine.json'), 'utf8'))
    expect(onDisk.dimensions.map((d) => d.id)).toContain('sort-reset-flow')
    // operator_overrides carried forward from the stale spine (full accumulated set,
    // coverageSpine.mjs calling contract) even though the fresh resolver output never
    // mentioned them.
    expect(onDisk.platform_matrix.map((e) => e.token)).toContain('Workstation-Report')
    expect(onDisk.operator_overrides.added.map((a) => a.token)).toContain('Workstation-Report')
  })

  it('degraded: invalid resolver output on resume falls back to the stale spine, prints the degraded-case REFINE_SPINE_STALE (check/re-run wording, Finding 2), and still proceeds (never blocks refine)', () => {
    runDir = seedRunDir(FEATURE_ID)
    writeFileSync(join(runDir, 'refine_spine_resolution.json'), JSON.stringify({ dimensions: 'not-an-array' }, null, 2))

    const result = run(runDir)

    expect(result.status, `stdout:\n${result.stdout}\nstderr:\n${result.stderr}`).toBe(0)
    // Fix round 1, Finding 2: a PRIOR spine exists here (STALE_SPINE, seeded by
    // seedRunDir) — this is the "degraded" case, distinct from the bootstrap ("absent")
    // case pinned in refine.runSmoke.test.mjs. It keeps the original check/re-run wording
    // (re-running --refine legitimately retries the resolver dispatch here).
    expect(result.stdout).toMatch(
      /REFINE_SPINE_STALE: spine not re-resolved against new evidence this round — dimensions may lag; check coverage_spine\.json \/ refine_spine_resolution\.json and re-run --refine/,
    )
    expect(result.stdout).toMatch(/^SPAWN_MANIFEST:/m)
    const manifestPath = result.stdout.match(/^SPAWN_MANIFEST:\s*(.+)$/m)[1].trim()
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    expect(manifest.requests[0].dispatch.agentName).toBe('qa-refine-diff')
    // Fix round 1, Finding 1: the diff-agent prompt must reflect the SAME degraded
    // outcome — the spine at spinePath is the existing, NOT-re-resolved one.
    expect(manifest.requests[0].dispatch.args.task).toMatch(/EXISTING spine — NOT re-resolved this round; may lag the new evidence/)

    // Spine on disk is unchanged — never blocked, never half-written.
    expect(JSON.parse(readFileSync(join(runDir, 'coverage_spine.json'), 'utf8'))).toEqual(STALE_SPINE)
  })

  it('no new evidence -> REFINE_NOOP path is byte-identical: the resolver is never dispatched and coverage_spine.json is untouched', async () => {
    runDir = seedRunDir(FEATURE_ID)
    // Make the evidence manifest agree with the CURRENT context/ + spine content, so
    // this round is a genuine no-op.
    const jiraContent = readFileSync(join(runDir, 'context', `jira_issue_${FEATURE_ID}.md`), 'utf8')
    const figmaContent = readFileSync(join(runDir, 'context', `figma_capture_late_${FEATURE_ID}.md`), 'utf8')
    const spineContent = readFileSync(join(runDir, 'coverage_spine.json'), 'utf8')
    // ADR 0025 revision 25: the run's full evidence-hash set also carries a
    // `capability:lifecycle` key (decision + article state) — a baseline that
    // omitted it would make isRefineNoop see a changed key SET and (correctly)
    // refuse to treat this as a no-op. Computed honestly via the real
    // resolver (not hand-typed), against the SAME task fields seedRunDir
    // wrote, so it can never silently drift from runRefine's own logic.
    // `source` (task-preserved vs. an already-persisted parity-map read) is
    // the only thing that can differ from the subprocess's own resolution
    // depending on test order, and it does not enter the fingerprint material.
    const decisionContext = await resolveDecisionContext({
      featureId: FEATURE_ID,
      task: { feature_id: FEATURE_ID, feature_type: 'parity-port', legacy_reference: 'Workstation', capability_applicability: 'not-applicable' },
      env: process.env,
      allowTaskSelfHeal: true,
    })
    const lifecycleHash = await buildCapabilityLifecycleFingerprint({ decisionContext })
    writeFileSync(join(runDir, 'refine_evidence_manifest.json'), JSON.stringify({
      hashes: {
        [`context/jira_issue_${FEATURE_ID}.md`]: hashOf(jiraContent),
        [`context/figma_capture_late_${FEATURE_ID}.md`]: hashOf(figmaContent),
        'coverage_spine.json': hashOf(spineContent),
        'capability:lifecycle': lifecycleHash,
      },
    }, null, 2))

    const result = run(runDir)

    expect(result.status, `stdout:\n${result.stdout}\nstderr:\n${result.stderr}`).toBe(0)
    expect(result.stdout).toMatch(/REFINE_NOOP/)
    expect(result.stdout).not.toMatch(/SPAWN_MANIFEST/)
    expect(existsSync(join(runDir, 'refine_spine_resolution.json'))).toBe(false)
    expect(JSON.parse(readFileSync(join(runDir, 'coverage_spine.json'), 'utf8'))).toEqual(STALE_SPINE)
  })
})

// Fix round 1, Finding 4: an operator-override-added platform_matrix token
// bypasses applySpineValueSanitizer (which only ever covered
// dimensions[].values[]) — a ";" in the token corrupts the "Applies to:
// <token>/<mode>; …" grammar's own item separator. The --refine
// re-resolution leg (resolveRefineSpine) must sanitize platform_matrix
// tokens too, same as the phase-2.5 leg (runPhase2_5.mjs).
describe('runRefine — spine-resolver leg sanitizes platform_matrix tokens (Finding 4)', () => {
  let runDir

  afterEach(() => {
    if (runDir) {
      rmSync(runDir, { recursive: true, force: true })
      runDir = undefined
    }
  })

  it('strips ";" from an operator-override-added platform_matrix token AND its modes[] carried forward from the stale spine (round 2 extends to modes)', () => {
    runDir = seedRunDir(FEATURE_ID)
    const staleSpineWithDirtyToken = {
      ...STALE_SPINE,
      operator_overrides: {
        added: [{ token: 'Workstation; DROP-Report', modes: ['authoring; DROP'], def: 'legacy desktop report' }],
        excluded: [],
      },
    }
    writeFileSync(join(runDir, 'coverage_spine.json'), JSON.stringify(staleSpineWithDirtyToken, null, 2))
    writeFileSync(join(runDir, 'refine_spine_resolution.json'), JSON.stringify(FRESH_RESOLVED_SPINE, null, 2))

    const result = run(runDir)

    expect(result.status, `stdout:\n${result.stdout}\nstderr:\n${result.stderr}`).toBe(0)
    const onDisk = JSON.parse(readFileSync(join(runDir, 'coverage_spine.json'), 'utf8'))
    expect(onDisk.platform_matrix.some((e) => e.token.includes(';'))).toBe(false)
    expect(onDisk.platform_matrix.map((e) => e.token)).toContain('Workstation DROP-Report')
    const added = onDisk.platform_matrix.find((e) => e.token === 'Workstation DROP-Report')
    expect(added.modes).toEqual(['authoring DROP'])
  })
})

// Fix round 1, Minor 3 fold-in (reviewer-described regression): the evidence manifest
// written at the end of a successful refine round must reflect the spine's REFRESHED
// content, not a pre-refresh snapshot — runRefine deliberately recomputes
// buildRefineEvidenceManifest fresh at the very end (after resolveRefineSpine may have
// overwritten coverage_spine.json in place) rather than reusing the `currManifest`
// snapshot taken before the spine-resolve leg. A two-invocation subprocess test proves
// this the same way an operator would notice a regression: round 1 completes a full
// spine-refresh + apply cycle end-to-end (both the resolver output and the dispositions
// are pre-seeded so round 1 resolves synchronously, no dispatch needed), then round 2 —
// with ZERO file changes since round 1's commit — must report REFINE_NOOP. If the
// manifest had instead captured the PRE-refresh spine hash, round 2 would see the
// on-disk (post-refresh) spine as "changed evidence" and wrongly re-dispatch.
describe('runRefine — evidence manifest reflects the post-refresh spine across two invocations (Minor 3 fold-in)', () => {
  let runDir

  afterEach(() => {
    if (runDir) {
      rmSync(runDir, { recursive: true, force: true })
      runDir = undefined
    }
  })

  it('round 2 (unchanged evidence) reports REFINE_NOOP after round 1 refreshed the spine and applied — proving the manifest was written post-refresh', () => {
    runDir = seedRunDir(FEATURE_ID)
    // Pre-seed BOTH legs' outputs so round 1 resolves fully synchronously (no
    // SPAWN_MANIFEST, no --resume needed) — this exercises the full commit phase,
    // including the final manifest rewrite, in one invocation.
    writeFileSync(join(runDir, 'refine_spine_resolution.json'), JSON.stringify(FRESH_RESOLVED_SPINE, null, 2))
    writeFileSync(join(runDir, 'refine_dispositions.json'), JSON.stringify({
      dispositions: [
        { scenario_title: '<P1> Existing scenario A', disposition: 'no-change', reason: 'evidence does not touch it' },
      ],
    }, null, 2))

    const kb = throwawayKnowledgeDir()
    const round1 = run(runDir, FEATURE_ID, kb)
    expect(round1.status, `round1 stdout:\n${round1.stdout}\nstderr:\n${round1.stderr}`).toBe(0)
    expect(round1.stdout).toMatch(/REFINE_APPLIED/)
    // Neither refine leg dispatched: both the resolver output and the
    // dispositions were pre-seeded, so round 1 resolves synchronously. Scoped
    // to the refine manifests (`.orch-refine-*`) rather than banning
    // SPAWN_MANIFEST outright — since S10 finding #3 a successful round also
    // runs phase7's wiki hook, whose compile manifest is a DIFFERENT and
    // expected dispatch. The blanket assertion predates that hook existing on
    // this path at all.
    expect(round1.stdout).not.toMatch(/\.orch-refine/)

    // Sanity: the spine on disk is now the MERGED (refreshed) content, not the stale one.
    const spineAfterRound1 = JSON.parse(readFileSync(join(runDir, 'coverage_spine.json'), 'utf8'))
    expect(spineAfterRound1.dimensions.map((d) => d.id)).toContain('sort-reset-flow')
    expect(spineAfterRound1).not.toEqual(STALE_SPINE)

    // Round 2: same runDir, no files touched since round 1's commit.
    const round2 = run(runDir, FEATURE_ID, kb)
    expect(round2.status, `round2 stdout:\n${round2.stdout}\nstderr:\n${round2.stderr}`).toBe(0)
    expect(round2.stdout).toMatch(/REFINE_NOOP/)
    expect(round2.stdout).not.toMatch(/\.orch-refine/)
    expect(round2.stdout).not.toMatch(/REFINE_SPINE_STALE/)
  }, 45000)
})

// Ship-blocked fix round 1, P0-C: resolveRefineSpine rebuilt the spine from the
// resolver's FRESH output, which is contractually forbidden from authoring
// `spine_contract_version`/`source_accounting` — mergeOperatorOverrides then
// spread that fresh (unstamped) spine, silently reverting an already-v2 plan
// to pre-002 on every --refine. Also, the leg's validateSpineShape(sanitized)
// call passed NO context, so a v2-stamped spine's completeness/parity checks
// ran against {} and could false-mark it stale.
const FEATURE_ID_V2 = 'BCIN-9421'
const TEN_VALUES_V2 = ['Integer', 'Long', 'Float', 'Double', 'Big Decimal', 'Date', 'DateTime', 'Time', 'Text', 'HTML']

// Mechanically complete (data-type via metric-data-type values, platform-leg
// via the Library-Report token) + the other four axes disposed + a complete
// source_accounting — this is what a real post-002 fresh-authoring run would
// have persisted.
const STALE_SPINE_V2 = {
  feature_key: FEATURE_ID_V2,
  spine_contract_version: 2,
  dimensions: [{ id: 'metric-data-type', values: TEN_VALUES_V2, source: 'kb:x', status: 'confirmed' }],
  platform_matrix: [{ token: 'Library-Report', modes: ['authoring'], def: 'd' }],
  taxonomy_dispositions: [
    { axis: 'object-type', disposition: 'not-applicable', reason: 'fixture' },
    { axis: 'structure-permutation', disposition: 'not-applicable', reason: 'fixture' },
    { axis: 'render-mode', disposition: 'not-applicable', reason: 'fixture' },
    { axis: 'settings-persistence', disposition: 'not-applicable', reason: 'fixture' },
  ],
  source_accounting: [
    { source: 'capability_matrix', outcome: 'not-applicable', evidence: 'skills/qa-plan-orchestrator/references/parity-map/X.json', reason: 'no capability_matrix slug' },
    { source: 'sibling_plans', outcome: 'not-applicable', evidence: 'output/x/context/sibling_plans_X/_fetch.json', reason: 'phase-1 sibling fetch produced no manifest' },
    { source: 'taxonomy_backstop', outcome: 'used', evidence: 'skills/qa-plan-orchestrator/references/interrogation-taxonomy.md' },
  ],
}

// The resolver's fresh re-resolution: adds a dimension, deliberately OMITS
// spine_contract_version/source_accounting (forbidden — must never author
// them) AND taxonomy_dispositions (exercises the "fresh omits it entirely"
// carry-forward branch). Carries its OWN `unconfirmed` admission (the
// resolver MAY author disposition rows — just never the two orchestrator-
// owned v2 fields) so the parity gate (feature_type parity-port, no
// capability evidence) downgrades to a WARNING instead of an error.
const FRESH_RESOLVED_SPINE_V2 = {
  feature_key: FEATURE_ID_V2,
  dimensions: [
    { id: 'metric-data-type', values: TEN_VALUES_V2, source: 'capability:capability-matrix-advanced-sort#metric-data-type', status: 'confirmed' },
    { id: 'sort-reset-flow', values: ['enabled', 'disabled'], source: 'context/figma_capture_late', status: 'confirmed' },
  ],
  platform_matrix: [{ token: 'Library-Report', modes: ['authoring'], def: 'd' }],
  unconfirmed: [{ id: 'parity-gap', reason: 'no capability evidence for this fixture' }],
}

function seedRunDirV2(FID, staleSpine = STALE_SPINE_V2) {
  const runDir = mkdtempSync(join(tmpdir(), 'qpo-refine-spine-v2-'))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeEmptyClarificationClaims(runDir)
  const jiraContent = '# Jira Issue\n\nsummary'
  writeFileSync(join(runDir, 'context', `jira_issue_${FID}.md`), jiraContent)
  writeFileSync(join(runDir, 'context', `figma_capture_late_${FID}.md`), 'late figma capture: introduces a new sort-reset flow')
  writeFileSync(join(runDir, 'qa_plan_final.md'), BASELINE_PLAN)
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: FID, feature_type: 'parity-port', legacy_reference: 'Workstation', capability_applicability: 'not-applicable' }, null, 2))
  writeFileSync(join(runDir, 'coverage_spine.json'), JSON.stringify(staleSpine, null, 2))
  writeFileSync(
    join(runDir, 'refine_evidence_manifest.json'),
    JSON.stringify({ hashes: { [`context/jira_issue_${FID}.md`]: hashOf(jiraContent), 'coverage_spine.json': hashOf(JSON.stringify(staleSpine, null, 2)) } }, null, 2),
  )
  return runDir
}

describe('runRefine — spine-resolver leg preserves v2 stamp + re-derives source_accounting + surfaces parity warnings (round 1 P0-C, round 2 F2)', () => {
  let runDir

  afterEach(() => {
    if (runDir) {
      rmSync(runDir, { recursive: true, force: true })
      runDir = undefined
    }
  })

  it('on resume: carries the v2 stamp forward (fresh output never authors it), RE-DERIVES source_accounting from current inputs (round 2 F2: never the stale block), carries taxonomy_dispositions forward (fresh omitted it), and is NOT false-staled by the v2 gate', () => {
    runDir = seedRunDirV2(FEATURE_ID_V2)
    writeFileSync(join(runDir, 'refine_spine_resolution.json'), JSON.stringify(FRESH_RESOLVED_SPINE_V2, null, 2))

    const result = run(runDir, FEATURE_ID_V2)

    expect(result.status, `stdout:\n${result.stdout}\nstderr:\n${result.stderr}`).toBe(0)
    // Not false-staled: a real validation context (not {}) was passed to
    // validateSpineShape, so the mechanically-complete + fully-disposed v2
    // spine validates ok despite carrying the v2 stamp.
    expect(result.stdout).not.toMatch(/REFINE_SPINE_STALE/)

    const onDisk = JSON.parse(readFileSync(join(runDir, 'coverage_spine.json'), 'utf8'))
    expect(onDisk.spine_contract_version).toBe(2)
    expect(onDisk.taxonomy_dispositions).toEqual(STALE_SPINE_V2.taxonomy_dispositions)
    // Round 2, F2: source_accounting reflects THIS round's inputs, not the
    // stale block written at original authoring time. BCIN-9421 has no
    // parity-map entry and no sibling manifest in this runDir, so:
    expect(onDisk.source_accounting.map((e) => e.source).sort()).toEqual(['capability_matrix', 'sibling_plans', 'taxonomy_backstop'])
    const sib = onDisk.source_accounting.find((e) => e.source === 'sibling_plans')
    expect(sib.outcome).toBe('not-applicable')
    // Provably re-derived: the evidence pointer names THIS run's manifest
    // location, not the stale block's 'output/x/...' placeholder.
    expect(sib.evidence).toContain(`sibling_plans_${FEATURE_ID_V2}/_fetch.json`)
    expect(sib.evidence).not.toBe(STALE_SPINE_V2.source_accounting[1].evidence)
    // The fresh resolver output's own update still landed.
    expect(onDisk.dimensions.map((d) => d.id)).toContain('sort-reset-flow')

    // The capability lane is declared not-applicable for this fixture, so the
    // parity diagnostic must NOT fire — a feature the operator marked as not
    // needing legacy research is never nagged for evidence it was never asked
    // to produce. The diagnostic's own loud-print coverage lives in
    // runPhase2_5.smoke.test.mjs, where the decision is `required`.
    expect(result.stderr).not.toMatch(/SPINE_PARITY_EVIDENCE_MISSING/)
  })

  // Round 2, Finding 2 (3-reviewer convergent): the round-1 carry-forward
  // persisted a stale/lying source_accounting while the validation GATE ran on
  // fresh evidence — a capability article that was `unreachable` at authoring
  // time but has since been restored (real precedent: the 8 XF article remaps
  // of v0.15.32.2) stayed recorded as `unreachable` forever. The refine leg
  // must re-derive the block from CURRENT inputs.
  it('original "unreachable" capability + article now present -> disk records "used" (re-derived), stamp preserved', () => {
    // BCIN-8337 has a REAL committed parity-map entry whose capability_matrix
    // slug resolves to the committed knowledge article; the stale block lies
    // that it was unreachable.
    const staleWithUnreachable = {
      ...STALE_SPINE_V2,
      feature_key: 'BCIN-8337',
      source_accounting: [
        { source: 'capability_matrix', outcome: 'unreachable', evidence: 'knowledge/domain/capability-matrix-advanced-sort.md', reason: 'article missing at authoring time' },
        { source: 'sibling_plans', outcome: 'not-applicable', evidence: 'output/x/context/sibling_plans_X/_fetch.json', reason: 'phase-1 sibling fetch produced no manifest' },
        { source: 'taxonomy_backstop', outcome: 'used', evidence: 'skills/qa-plan-orchestrator/references/interrogation-taxonomy.md' },
      ],
    }
    runDir = seedRunDirV2('BCIN-8337', staleWithUnreachable)
    // Fresh resolution keeps the metric-data-type dimension, which CITES the
    // article (`capability:<slug>#<stanza-id>`) and emits a subset of that
    // stanza's values — so consumption is proven this round. Gap 4: a bare id
    // collision no longer credits anything.
    writeFileSync(join(runDir, 'refine_spine_resolution.json'), JSON.stringify({
      ...FRESH_RESOLVED_SPINE_V2,
      feature_key: 'BCIN-8337',
    }, null, 2))

    // ADR 0025: the capability_matrix association now flows through the
    // decision gate's persisted shard, not a single parity-map.json — an
    // ISOLATED shard here reproduces the REAL committed BCIN-8337 entry's
    // association (capability_matrix -> the real knowledge/domain article)
    // so this round mechanically consumes it, without touching the committed
    // references/parity-map/ shard itself (structural guard,
    // test-setup/parity-map-isolation.mjs). Bound to the SAME
    // legacy_reference ('Workstation') seedRunDirV2's task.json self-heals to
    // via the real hashCapabilityReference — a mismatched hash would leave
    // the association inert (capabilityAssociationMatchesDecision) and the
    // outcome would stay 'not-applicable' instead of 'used'.
    const parityMapDir = mkdtempSync(join(tmpdir(), 'fqpo-parity-map-bcin8337-'))
    writeFileSync(join(parityMapDir, 'BCIN-8337.json'), JSON.stringify({
      schema_version: 1,
      feature_key: 'BCIN-8337',
      entry: {
        feature_type: 'parity-port',
        legacy_reference: 'Workstation',
        capability_applicability: 'required',
        capability_matrix: 'capability-matrix-advanced-sort',
        capability_reference_hash: hashCapabilityReference('Workstation'),
      },
    }, null, 2))

    const result = run(runDir, 'BCIN-8337', { FQPO_PARITY_MAP_DIR: parityMapDir })

    expect(result.status, `stdout:\n${result.stdout}\nstderr:\n${result.stderr}`).toBe(0)
    expect(result.stdout).not.toMatch(/REFINE_SPINE_STALE/)

    const onDisk = JSON.parse(readFileSync(join(runDir, 'coverage_spine.json'), 'utf8'))
    expect(onDisk.spine_contract_version).toBe(2)
    const cap = onDisk.source_accounting.find((e) => e.source === 'capability_matrix')
    expect(cap.outcome).toBe('used')
    expect(cap.evidence).toBe('knowledge/domain/capability-matrix-advanced-sort.md')
    // Evidence consumed -> the parity gate does not fire at all this round.
    expect(result.stderr).not.toMatch(/SPINE_PARITY_EVIDENCE_MISSING/)
  })
})

// Fix round 2, Finding 3: on a failed re-resolution validation the leg printed
// warnings but DISCARDED validation.errors before returning stale — the
// operator saw a reason-less REFINE_SPINE_STALE with no way to know WHAT the
// resolver got wrong. The errors must reach the same console.warn channel.
describe('runRefine — spine-resolver leg surfaces validation errors before returning stale (round 2, F3)', () => {
  let runDir

  afterEach(() => {
    if (runDir) {
      rmSync(runDir, { recursive: true, force: true })
      runDir = undefined
    }
  })

  it('an invalid resolver output prints the specific validation error(s) on stderr, not just the generic REFINE_SPINE_STALE', () => {
    runDir = seedRunDir(FEATURE_ID)
    writeFileSync(join(runDir, 'refine_spine_resolution.json'), JSON.stringify({ dimensions: 'not-an-array' }, null, 2))

    const result = run(runDir)

    expect(result.status, `stdout:\n${result.stdout}\nstderr:\n${result.stderr}`).toBe(0)
    expect(result.stdout).toMatch(/REFINE_SPINE_STALE/)
    // The actual rejection reason is visible, on the warn channel.
    expect(result.stderr).toMatch(/dimensions must be an array/)
  })
})

// Task 6 (2026-07-17 capability-evidence-acquisition plan): "required means
// consumed" (ADR 0025 §3) now blocks --refine too, not just fresh authoring
// (runPhase2_5.mjs) and finalized re-entry (also runPhase2_5.mjs). Before this
// task, resolveRefineSpine's requiredConsumption branch only console.warn'd
// and degraded to the stale spine — --refine would keep applying disposition
// edits to the plan text forever over an incomplete spine. This is the ONE
// exception to resolveRefineSpine's documented "never throws for a spine
// failure" contract (the capabilityErrors branch just above — a spoofed/
// invalid citation — is UNCHANGED and still degrades; see scenario 12 in the
// phase2_5-integration eval).
//
// THE HARD RULE (plan controller addendum §2): a halt whose remedy cannot be
// reached is worse than no halt. The second test below proves the remedy
// named in the halt message — re-declare capability_applicability=not-
// applicable via FQPO_FEATURE_TYPE — actually clears the halt on the very
// next --refine invocation, reusing the SAME pre-seeded refine_spine_resolution.json
// (round 1's throw happens before that file is ever archived/consumed).
const FEATURE_ID_REQ = 'BCIN-9422'

const REQUIRED_STALE_SPINE = {
  feature_key: FEATURE_ID_REQ,
  spine_contract_version: 2,
  dimensions: [{ id: 'metric-data-type', values: ['Integer'], source: 'kb:x', status: 'confirmed' }],
  platform_matrix: [{ token: 'Library-Report', modes: ['authoring'], def: 'd' }],
  taxonomy_dispositions: [
    { axis: 'object-type', disposition: 'not-applicable', reason: 'fixture' },
    { axis: 'structure-permutation', disposition: 'not-applicable', reason: 'fixture' },
    { axis: 'render-mode', disposition: 'not-applicable', reason: 'fixture' },
    { axis: 'settings-persistence', disposition: 'not-applicable', reason: 'fixture' },
  ],
}

// The fresh resolver output consumes NOTHING from the capability lane (no
// `capability:<slug>#...` token anywhere) while the decision stays `required`
// and no parity-map association exists for this feature in the isolated
// FQPO_PARITY_MAP_DIR (test-setup/parity-map-isolation.mjs) — so there is no
// possible evidence to consume, deterministically, offline.
const REQUIRED_FRESH_RESOLVED_SPINE = {
  feature_key: FEATURE_ID_REQ,
  dimensions: [{ id: 'metric-data-type', values: ['Integer', 'HTML'], source: 'kb:x', status: 'confirmed' }],
  platform_matrix: [{ token: 'Library-Report', modes: ['authoring'], def: 'd' }],
}

function seedRequiredRunDir(FID) {
  const runDir = mkdtempSync(join(tmpdir(), 'qpo-refine-required-'))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeEmptyClarificationClaims(runDir)
  const jiraContent = '# Jira Issue\n\nsummary'
  writeFileSync(join(runDir, 'context', `jira_issue_${FID}.md`), jiraContent)
  writeFileSync(join(runDir, 'qa_plan_final.md'), BASELINE_PLAN)
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: FID, feature_type: 'parity-port', legacy_reference: 'Workstation', capability_applicability: 'required' }, null, 2))
  writeFileSync(join(runDir, 'coverage_spine.json'), JSON.stringify(REQUIRED_STALE_SPINE, null, 2))
  writeFileSync(
    join(runDir, 'refine_evidence_manifest.json'),
    JSON.stringify({ hashes: { [`context/jira_issue_${FID}.md`]: hashOf(jiraContent), 'coverage_spine.json': hashOf(JSON.stringify(REQUIRED_STALE_SPINE, null, 2)) } }, null, 2),
  )
  return runDir
}

describe('runRefine — required evidence not consumed HARD-BLOCKS refine too (Task 6)', () => {
  let runDir

  afterEach(() => {
    if (runDir) {
      rmSync(runDir, { recursive: true, force: true })
      runDir = undefined
    }
  })

  it('hard-fails with exit code 6 and CAPABILITY_REQUIRED_EVIDENCE_NOT_CONSUMED when the fresh resolver output consumes nothing, coverage_spine.json left untouched', () => {
    runDir = seedRequiredRunDir(FEATURE_ID_REQ)
    writeFileSync(join(runDir, 'refine_spine_resolution.json'), JSON.stringify(REQUIRED_FRESH_RESOLVED_SPINE, null, 2))

    const result = run(runDir, FEATURE_ID_REQ)

    expect(result.status, `stdout:\n${result.stdout}\nstderr:\n${result.stderr}`).toBe(6)
    expect(result.stderr).toMatch(/CAPABILITY_REQUIRED_EVIDENCE_NOT_CONSUMED/)
    expect(result.stdout).not.toMatch(/REFINE_APPLIED/)
    // Untouched -- the halt must never persist a half-resolved spine.
    expect(JSON.parse(readFileSync(join(runDir, 'coverage_spine.json'), 'utf8'))).toEqual(REQUIRED_STALE_SPINE)
  })

  it('the SAME halted feature clears on the next --refine invocation when re-declared not-applicable via FQPO_FEATURE_TYPE (proves the remedy is reachable, per plan controller addendum §2)', () => {
    runDir = seedRequiredRunDir(FEATURE_ID_REQ)
    writeFileSync(join(runDir, 'refine_spine_resolution.json'), JSON.stringify(REQUIRED_FRESH_RESOLVED_SPINE, null, 2))

    // Round 1: halts (same shape as the test above).
    const round1 = run(runDir, FEATURE_ID_REQ)
    expect(round1.status, `stdout:\n${round1.stdout}\nstderr:\n${round1.stderr}`).toBe(6)
    expect(round1.stderr).toMatch(/CAPABILITY_REQUIRED_EVIDENCE_NOT_CONSUMED/)

    // Round 2: re-declare not-applicable via the SAME declaration channel every
    // leg reads first (resolveDecisionContext, before self-heal). Reuses the
    // SAME refine_spine_resolution.json round 1 left on disk (never
    // consumed/archived by a halted round).
    const round2 = run(runDir, FEATURE_ID_REQ, {
      FQPO_FEATURE_TYPE: 'feature_type=parity-port legacy_reference=Workstation capability_applicability=not-applicable',
    })
    expect(round2.status, `stdout:\n${round2.stdout}\nstderr:\n${round2.stderr}`).toBe(0)
    expect(round2.stderr).not.toMatch(/CAPABILITY_REQUIRED_EVIDENCE_NOT_CONSUMED/)
    // Proof the halt genuinely cleared (not just that a later step failed
    // differently): the spine actually refreshed away from the untouched stale
    // one, and the new decision landed on disk.
    const onDisk = JSON.parse(readFileSync(join(runDir, 'coverage_spine.json'), 'utf8'))
    expect(onDisk).not.toEqual(REQUIRED_STALE_SPINE)
    expect(onDisk.capability_applicability).toBe('not-applicable')
  }, 45000)
})
