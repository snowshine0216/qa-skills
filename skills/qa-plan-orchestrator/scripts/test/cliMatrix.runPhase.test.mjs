// WS0-4a: compatibility oracle for runPhase.mjs's CLI exit-code matrix and
// marker-order trace — pins TODAY's measured behavior so a future extraction
// goes red on any change to an exit code, a marker string, or marker ORDER.
//
// Does NOT re-pin what already covers exactly (per the brief): runPhase2_5.smoke
// (exit 6), runPhase2_5.routingHalt (exit 5), refine.runSmoke (exits 4/3),
// refine.spineResolve (exit 6), runPhaseCli.smoke (exit 1, missing args). Two
// brand-new rows: postValidatePhase1's REMEDIATION_REQUIRED halt (exit 2), and
// the generic `Number.isFinite(error.code) ? error.code : 1` translation's two
// required cases (one .code-carrying, one plain-Error).
import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnResilient } from '../../../../test-support/spawnResilient.mjs'
import { NODE_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'
import { markerSequence, streamTrace } from './cliMatrix.markerTrace.mjs'
import { formatStructuredHalt } from '../lib/postValidate/validationRunner.mjs'

const SKILL_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const RUN_PHASE = join(SKILL_ROOT, 'scripts', 'lib', 'runPhase.mjs')
// A test's budget must clear its spawn sum by SETUP_HEADROOM_MS, or it has nothing
// left for its own fixture writes — lib/spawnBudget/rule.mjs enforces that, and
// `TWO_SPAWN_BUDGET_MS` alone left exactly zero.
const SETUP_HEADROOM_MS = 5000
const TWO_SPAWN_BUDGET_MS = NODE_TIMEOUT_MS * 2 + SETUP_HEADROOM_MS

const dirs = []
const tempDir = (prefix) => {
  const d = mkdtempSync(join(tmpdir(), prefix))
  dirs.push(d)
  return d
}
afterEach(() => { while (dirs.length) rmSync(dirs.pop(), { recursive: true, force: true }) })

function runPhase(args, env = {}) {
  return spawnResilient(process.execPath, [RUN_PHASE, ...args], {
    cwd: SKILL_ROOT,
    encoding: 'utf8',
    timeout: NODE_TIMEOUT_MS,
    env: { ...process.env, ...env },
  })
}

describe('runPhase.mjs — generic exit-code translation (runPhaseCli.mjs:347, Number.isFinite(error.code) ? error.code : 1)', () => {
  // Plain-Error case: "Unsupported phase" never sets .code, so it always maps
  // to 1 regardless of which unsupported phaseId was requested.
  it('plain-Error case: an unsupported phaseId exits exactly 1 with "Unsupported phase: <id>" on stderr, nothing on stdout', () => {
    const runDir = tempDir('runphase-unsupported-')
    const res = runPhase(['bogus_phase', 'TEST-UNSUPPORTED', runDir])
    expect(res.status, `stdout:\n${res.stdout}\nstderr:\n${res.stderr}`).toBe(1)
    expect(res.stderr.trim()).toBe('Unsupported phase: bogus_phase')
    expect(res.stdout).toBe('')
    // No structured marker fires on this path at all — a plain usage error.
    expect(markerSequence(res.stdout, res.stderr)).toEqual([])
  }, TWO_SPAWN_BUDGET_MS)

  // .code-carrying case: postValidatePhase1's REMEDIATION_REQUIRED sets
  // error.code = 2 (runPhase.mjs:1431) — zero prior subprocess pins (grepped).
  // spawnPhase1Agents ALWAYS rebuilds spawn_history from
  // getSourceFamilyArtifactPaths, which only knows jira/confluence/github/
  // figma — an UNRECOGNIZED family ('slack') gets an empty declared
  // artifact_paths[], the one way this halt fires. A recognized family (e.g.
  // 'jira', see the success fixture below) can never reach this branch —
  // its declared paths always satisfy the completeness check regardless of
  // what the stubbed agent actually wrote.
  it('.code-carrying case: an unrecognized requested_source_families entry exits exactly 2 with REMEDIATION_REQUIRED on stderr', () => {
    const runDir = tempDir('runphase-remediation-')
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: 'TSTP1-101', current_phase: 'phase_0_5_ux_preflight', requested_source_families: ['slack'], supporting_issue_keys: [] }))
    writeFileSync(join(runDir, 'run.json'), '{}')
    // Resume: pre-seed the (fake) agent output so spawnPhase1Agents's
    // runSourceFamilyAgents finds it "already ready" and does not throw
    // OrchestratorSpawnSignal — control reaches postValidatePhase1 in this
    // same invocation.
    writeFileSync(join(runDir, 'phase1_slack_output.md'), 'dummy slack output')

    const res = runPhase(['phase1', 'TSTP1-101', runDir], { SPAWN_BRIDGE: 'orchestrator' })
    expect(res.status, `stdout:\n${res.stdout}\nstderr:\n${res.stderr}`).toBe(2)
    expect(res.stderr).toMatch(/^REMEDIATION_REQUIRED: slack$/m)
    expect(res.stderr).toContain('Spawn entry has unknown source family: slack')
    // The sibling-plan lane runs to completion on stdout BEFORE
    // postValidatePhase1 throws (the "already ready" resume reaches it in
    // full); REMEDIATION_REQUIRED is the halt marker, on stderr (never stdout).
    expect(markerSequence(res.stdout, res.stderr)).toEqual(['PHASE_1_SIBLING_PLANS', 'REMEDIATION_REQUIRED'])
  }, TWO_SPAWN_BUDGET_MS)
})

describe('runPhase.mjs — marker-order traces', () => {
  it('spawn-handoff path: a fresh phase1 dispatch emits exactly one SPAWN_MANIFEST marker on stdout, exit 0', () => {
    const runDir = tempDir('runphase-spawnhandoff-')
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: 'TSTP1-102', current_phase: 'phase_0_5_ux_preflight', requested_source_families: ['jira'] }))
    writeFileSync(join(runDir, 'run.json'), '{}')
    const res = runPhase(['phase1', 'TSTP1-102', runDir], { SPAWN_BRIDGE: 'orchestrator' })
    expect(res.status, `stdout:\n${res.stdout}\nstderr:\n${res.stderr}`).toBe(0)
    // Stream-pinned (markerSequence alone is stream-blind — the real
    // orchestrator greps stdout specifically for SPAWN_MANIFEST; an extraction
    // that rerouted this to stderr must fail here).
    expect(streamTrace(res)).toEqual([{ stream: 'stdout', marker: 'SPAWN_MANIFEST' }])
  }, TWO_SPAWN_BUDGET_MS)

  it('resume path: current_phase already past the phase1 gate emits exactly one PHASE_ALREADY_COMPLETE marker, exit 0', () => {
    const runDir = tempDir('runphase-resume-')
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: 'TSTP1-103', current_phase: 'phase_2_artifact_index', requested_source_families: ['jira'] }))
    writeFileSync(join(runDir, 'run.json'), '{}')
    const res = runPhase(['phase1', 'TSTP1-103', runDir], { SPAWN_BRIDGE: 'orchestrator' })
    expect(res.status, `stdout:\n${res.stdout}\nstderr:\n${res.stderr}`).toBe(0)
    expect(res.stdout.trim()).toBe('PHASE_ALREADY_COMPLETE: phase1')
    expect(markerSequence(res.stdout, res.stderr)).toEqual(['PHASE_ALREADY_COMPLETE'])
  }, TWO_SPAWN_BUDGET_MS)

  it('success path: a recognized family completes, full ordered marker trace, all four markers on stdout, exit 0', () => {
    const runDir = tempDir('runphase-success-')
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: 'TSTP1-104', current_phase: 'phase_0_5_ux_preflight', requested_source_families: ['jira'], supporting_issue_keys: [] }))
    writeFileSync(join(runDir, 'run.json'), '{}')
    writeFileSync(join(runDir, 'phase1_jira_output.md'), 'dummy jira output')
    writeFileSync(join(runDir, 'context', 'spine_source_candidates_jira.json'), JSON.stringify({ sources: [], obligations: [] }))
    const res = runPhase(['phase1', 'TSTP1-104', runDir], { SPAWN_BRIDGE: 'orchestrator' })
    expect(res.status, `stdout:\n${res.stdout}\nstderr:\n${res.stderr}`).toBe(0)
    // Measured (finding 6): sibling-plan + PHASE_1_ARTIFACT_WARNING (the stub
    // wrote no context/ artifacts) are now in vocabulary — the full real
    // sequence, not just the terminal marker. Stream-pinned: all on stdout.
    expect(streamTrace(res)).toEqual([
      { stream: 'stdout', marker: 'PHASE_1_SIBLING_PLANS' },
      { stream: 'stdout', marker: 'PHASE_1_ARTIFACT_WARNING' },
      { stream: 'stdout', marker: 'PHASE_1_COMPLETE' },
    ])
  }, TWO_SPAWN_BUDGET_MS)

  // One validation failure (phase4a resume): reuses runPhaseCli.smoke.test.mjs's
  // third-test fixture. That test only asserts "no SPAWN_MANIFEST on resume" /
  // "no phantom r2 draft"; this adds the exit code + ordered structured-halt.
  it('one validation failure: phase4a resume with an under-specified draft halts with the ordered HALT_REASON/PHASE/NEXT_ACTION/VALIDATOR_FAILURES block on stderr, exit 1', () => {
    const runDir = tempDir('runphase-valfail-')
    const draftDir = join(runDir, 'drafts')
    const contextDir = join(runDir, 'context')
    mkdirSync(draftDir, { recursive: true })
    mkdirSync(contextDir, { recursive: true })
    mkdirSync(join(runDir, 'eval'), { recursive: true })

    const minimalDraft = '# QA Plan — phase4a\n\n## Phase 4a Subcategory Draft\n\n### Sample Subcategory\n- <P1> Sample scenario\n  - **Action:** Open the dossier from a Library card.\n  - **Expected:** Dossier renders with all panels.\n\n## Explicit Exclusions\n\n1. Out-of-scope item one\n'
    writeFileSync(join(draftDir, 'qa_plan_phase4a_r1.md'), minimalDraft)
    writeFileSync(join(runDir, 'phase4a_output_r1.md'), minimalDraft)
    writeFileSync(join(contextDir, 'artifact_lookup_TEST-VALFAIL-1.md'), '# artifact lookup\n')

    writeFileSync(join(runDir, 'task.json'), JSON.stringify({
      feature_id: 'TEST-VALFAIL-1', primary_feature_id: 'TEST-VALFAIL-1', run_key: 'valfail-1',
      overall_status: 'in_progress', current_phase: 'phase_3_coverage_mapping', report_state: 'DRAFT_EXISTS',
      selected_mode: 'auto', requested_source_families: ['jira'], completed_source_families: ['jira'],
      has_supporting_artifacts: false, spawn_plan: [], artifacts: {}, latest_draft_version: null,
      latest_draft_path: 'drafts/qa_plan_phase4a_r1.md', latest_draft_phase: 'phase4a',
      latest_review_version: null, latest_validation_version: null,
      phase4a_round: 0, phase4b_round: 0, phase5a_round: 0, phase5b_round: 0, phase6_round: 0,
      phase4a_disk_round: 0, phase4b_disk_round: 0, phase5a_disk_round: 0, phase5b_disk_round: 0, phase6_disk_round: 0,
      return_to_phase: null, rerun_active_for_phase: '', created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
    }, null, 2))
    writeFileSync(join(runDir, 'run.json'), JSON.stringify({
      run_key: 'valfail-1', blocking_issues: [], advisories: [], bypass_audit_log: [], spawn_history: [], updated_at: new Date().toISOString(),
    }, null, 2))

    const res = runPhase(['phase4a', 'TEST-VALFAIL-1', runDir], { SPAWN_BRIDGE: 'orchestrator' })
    expect(res.status, `stdout:\n${res.stdout}\nstderr:\n${res.stderr}`).toBe(1)
    expect(res.stdout).toBe('')
    expect(markerSequence(res.stdout, res.stderr)).toEqual(['HALT_REASON', 'PHASE:', 'NEXT_ACTION', 'VALIDATOR_FAILURES'])
    expect(res.stderr).toContain('HALT_REASON: validation-failed')
    expect(res.stderr).toContain('PHASE: phase4a')
    expect(res.stderr).toMatch(/is missing a scenario layer/)
  }, TWO_SPAWN_BUDGET_MS)
})

describe('formatStructuredHalt (runPhase.mjs:2178) — exact internal field order (the operator contract)', () => {
  it('every field present: HALT_REASON, PHASE, EXPECTED_INPUT, EXPECTED_OUTPUT, NEXT_ACTION, blank line, VALIDATOR_FAILURES, then indented bullets', () => {
    const block = formatStructuredHalt({
      phaseId: 'phase5a', reason: 'phase5a-no-diff', expectedInput: '/run/before.md',
      expectedOutput: '/run/after.md', nextAction: 'edit the draft',
      failures: ['check A: failed', 'check B: failed'],
    })
    expect(block.split('\n')).toEqual([
      'HALT_REASON: phase5a-no-diff', 'PHASE: phase5a', 'EXPECTED_INPUT: /run/before.md',
      'EXPECTED_OUTPUT: /run/after.md', 'NEXT_ACTION: edit the draft', '',
      'VALIDATOR_FAILURES:', '  - check A: failed', '  - check B: failed',
    ])
  })

  it('optional fields omitted entirely (not blank) when absent — only HALT_REASON and PHASE are unconditional', () => {
    const block = formatStructuredHalt({ phaseId: 'phase3', reason: 'unknown-thing' })
    expect(block.split('\n')).toEqual(['HALT_REASON: unknown-thing', 'PHASE: phase3'])
  })

  it('failures[] with only blank/whitespace entries filtered out — no VALIDATOR_FAILURES block at all', () => {
    const block = formatStructuredHalt({ phaseId: 'phase4a', reason: 'r', failures: ['', '   ', null] })
    expect(block.split('\n')).toEqual(['HALT_REASON: r', 'PHASE: phase4a'])
  })

  it('missing phaseId/reason default to "unknown" — never throws, never blank', () => {
    const block = formatStructuredHalt({})
    expect(block.split('\n')).toEqual(['HALT_REASON: unknown', 'PHASE: unknown'])
  })
})

describe('FQPO_PHASE5A_REVIEW_SEED sticky stamp (Stage 3)', () => {
  it('stamps phase5a_review_seed_enabled once and ignores later env flips on resume', async () => {
    const { nextPhase5aReviewSeedStamp, phase5aReviewSeedContradictsEnv } = await import(
      '../lib/promptDrafting/phase5aReviewSeedEnv.mjs'
    )
    let task = {}
    task.phase5a_review_seed_enabled = nextPhase5aReviewSeedStamp(task, { FQPO_PHASE5A_REVIEW_SEED: '1' })
    expect(task.phase5a_review_seed_enabled).toBe(true)
    expect(phase5aReviewSeedContradictsEnv(task, { FQPO_PHASE5A_REVIEW_SEED: '0' })).toBe(true)
    task.phase5a_review_seed_enabled = nextPhase5aReviewSeedStamp(task, { FQPO_PHASE5A_REVIEW_SEED: '0' })
    expect(task.phase5a_review_seed_enabled).toBe(true)
  })

  it('production unset resolves false; benchmark unset throws', async () => {
    const {
      resolvePhase5aReviewSeed,
      PHASE5A_REVIEW_SEED_UNSET_ERROR,
    } = await import('../lib/promptDrafting/phase5aReviewSeedEnv.mjs')
    expect(resolvePhase5aReviewSeed({}, { mode: 'production' })).toBe(false)
    expect(() => resolvePhase5aReviewSeed({}, { mode: 'benchmark' })).toThrow(PHASE5A_REVIEW_SEED_UNSET_ERROR)
  })
})
