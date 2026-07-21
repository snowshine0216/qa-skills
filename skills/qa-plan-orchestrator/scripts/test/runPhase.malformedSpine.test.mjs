/**
 * Task 4.6 review fix (controller decision) — MALFORMED-but-present
 * coverage_spine.json at phase 3 must HARD FAIL loudly, not silently
 * degrade to a zero-row spine. Absent coverage_spine.json continues to
 * degrade exactly as before (0 dims, no spine rows, no failure) —
 * back-compat for pre-Milestone-④ runs.
 *
 * The Task 4.6 refactor's loadCoverageSpine (runPhase.mjs) caught JSON
 * parse errors and returned {} unconditionally, so a corrupted
 * coverage_spine.json silently produced: budget spine input 0 (postValidatePhase3)
 * AND zero seeded spine rows in the coverage ledger (preparePhase3Artifacts)
 * — a silent-drop failure mode, consistent with runPhase2_5.mjs's
 * loadExistingSpineOrThrow (PHASE_2_5_MALFORMED_SPINE), which already hard-fails
 * on malformed spine at phase 2.5.
 *
 * Harness: two fixture shapes exercise the two phase-3 call sites that read
 * coverage_spine.json, mirroring the existing phase-3 test patterns:
 *  - "fresh dispatch" (no phase3_output.md marker) exercises
 *    preparePhase3Artifacts (mirrors spineToLedger.test.mjs).
 *  - "resume after dispatch" (phase3_output.md marker present) exercises
 *    postValidatePhase3's budget computation (mirrors
 *    runPhase.priorityBudgetPersisted.test.mjs).
 * Both spawn the real CLI entrypoint (runPhaseCli calls process.exit(), which
 * would kill the vitest worker if invoked in-process).
 */
import { spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, it, expect, afterEach } from 'vitest'

const SKILL_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')

function buildTask(featureId, runKey) {
  return {
    feature_id: featureId,
    primary_feature_id: featureId,
    run_key: runKey,
    overall_status: 'in_progress',
    current_phase: 'phase_1_evidence_gathering',
    report_state: 'CONTEXT_ONLY',
    selected_mode: 'auto',
    requested_source_families: ['jira'],
    completed_source_families: ['jira'],
    deep_research_topics: [],
    supporting_issue_keys: [],
    has_supporting_artifacts: false,
    spawn_plan: [],
    artifacts: {},
    latest_draft_version: null,
    latest_draft_path: null,
    latest_draft_phase: null,
    latest_review_version: null,
    latest_validation_version: null,
    phase3_attempts: 0,
    phase4a_round: 0,
    phase4b_round: 0,
    phase5a_round: 0,
    phase5b_round: 0,
    phase6_round: 0,
    phase4a_disk_round: 0,
    phase4b_disk_round: 0,
    phase5a_disk_round: 0,
    phase5b_disk_round: 0,
    phase6_disk_round: 0,
    return_to_phase: null,
    rerun_active_for_phase: '',
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  }
}

function setupFixture(featureId, runKey, { cachedResume }) {
  const runDir = mkdtempSync(join(tmpdir(), 'phase3-malformed-spine-'))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  mkdirSync(join(runDir, 'drafts'), { recursive: true })
  mkdirSync(join(runDir, 'eval'), { recursive: true })

  if (cachedResume) {
    // Cached-output marker: isPhase3ResumeAfterDispatch short-circuits agent
    // dispatch straight to postValidatePhase3 (the budget-computation call site).
    writeFileSync(join(runDir, 'phase3_output.md'), 'phase3 complete\n')
    writeFileSync(
      join(runDir, 'context', `coverage_ledger_${featureId}.md`),
      '# Coverage Ledger\n\n## Scenario Mapping Table\n| scenario id | mapped candidate | mapped capability | recommended section | priority |\n| --- | --- | --- | --- | --- |\n| S1 | C1 | Open dashboard | EndToEnd | P1 |\n\n## Coverage Distribution Summary\n- candidate_count: 1\n\n## Explicit Exclusions\n- none\n'
    )
  }

  // assertPhasePrerequisites requires artifact_lookup to exist for phase3.
  writeFileSync(
    join(runDir, 'context', `artifact_lookup_${featureId}.md`),
    '# Artifact Lookup\n\n| Artifact | Status |\n|---|---|\n| coverage_ledger.md | present |\n'
  )

  writeFileSync(join(runDir, 'task.json'), JSON.stringify(buildTask(featureId, runKey), null, 2))
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({
    run_key: runKey,
    wiki_knowledge_slugs: [],
    blocking_issues: [],
    advisories: [],
    bypass_audit_log: [],
    spawn_history: [],
    updated_at: new Date().toISOString(),
  }, null, 2))

  return runDir
}

function runPhase3(runDir, featureId) {
  return spawnSync(
    process.execPath,
    ['scripts/lib/runPhase.mjs', 'phase3', featureId, runDir],
    {
      cwd: SKILL_ROOT,
      timeout: 20_000,
      env: { ...process.env, SPAWN_BRIDGE: 'orchestrator' },
    }
  )
}

describe('phase 3 malformed coverage_spine.json (Task 4.6 review fix)', () => {
  let runDir

  afterEach(() => {
    if (runDir) {
      rmSync(runDir, { recursive: true, force: true })
      runDir = undefined
    }
  })

  it('hard-fails with PHASE_3_MALFORMED_SPINE on resume-after-dispatch (postValidatePhase3 budget call site)', () => {
    const featureId = 'TEST-MALFORMED-SPINE-1'
    runDir = setupFixture(featureId, 'test-run-malformed-1', { cachedResume: true })
    writeFileSync(join(runDir, 'coverage_spine.json'), '{ not valid json ]')

    const result = runPhase3(runDir, featureId)

    // WS0-4a: tightened from `.not.toBe(0)` — PHASE_3_MALFORMED_SPINE is a plain
    // `Error` (no `.code` set), so runPhaseCli's generic translation
    // (`Number.isFinite(error.code) ? error.code : 1`) always yields exactly 1.
    // Measured via direct subprocess replay of this exact fixture (WS0-4a).
    expect(result.status, `stdout:\n${result.stdout}\nstderr:\n${result.stderr}`).toBe(1)
    expect(result.stderr.toString()).toContain('PHASE_3_MALFORMED_SPINE')
    expect(result.stderr.toString()).toContain(join(runDir, 'coverage_spine.json'))

    const taskAfter = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    // Budget must never be silently computed off a dropped spine.
    expect(taskAfter.priority_budget).toBeUndefined()
  })

  it('hard-fails with PHASE_3_MALFORMED_SPINE on fresh dispatch (preparePhase3Artifacts ledger-seed call site)', () => {
    const featureId = 'TEST-MALFORMED-SPINE-2'
    runDir = setupFixture(featureId, 'test-run-malformed-2', { cachedResume: false })
    writeFileSync(join(runDir, 'coverage_spine.json'), '{ not valid json ]')

    const result = runPhase3(runDir, featureId)

    // WS0-4a: tightened from `.not.toBe(0)` — see the sibling test above for why
    // this plain `Error` always maps to exactly 1.
    expect(result.status, `stdout:\n${result.stdout}\nstderr:\n${result.stderr}`).toBe(1)
    expect(result.stderr.toString()).toContain('PHASE_3_MALFORMED_SPINE')

    // No half-seeded state: the ledger must not be written at all off a
    // corrupted spine (the budget read and the ledger seed must agree).
    expect(existsSync(join(runDir, 'context', `coverage_ledger_${featureId}.json`))).toBe(false)
  })

  it('absent coverage_spine.json still degrades silently on fresh dispatch (back-compat pin)', () => {
    const featureId = 'TEST-ABSENT-SPINE-1'
    runDir = setupFixture(featureId, 'test-run-absent-1', { cachedResume: false })
    // No coverage_spine.json written at all.

    const result = runPhase3(runDir, featureId)

    // Fresh dispatch throws OrchestratorSpawnSignal (relayed as SPAWN_MANIFEST,
    // caught by runPhaseCli) after preparePhase3Artifacts already ran — exit 0.
    expect(result.status, `stdout:\n${result.stdout}\nstderr:\n${result.stderr}`).toBe(0)
    expect(result.stdout.toString()).toContain('SPAWN_MANIFEST')

    const ledgerJson = JSON.parse(readFileSync(join(runDir, 'context', `coverage_ledger_${featureId}.json`), 'utf8'))
    expect(ledgerJson.candidates).toEqual([])
  })
})
