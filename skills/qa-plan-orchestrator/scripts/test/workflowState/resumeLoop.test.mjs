/**
 * Integration test: resume-loop bug fix
 *
 * Bug: when task has phase4a_round=0 but disk already has
 * drafts/qa_plan_phase4a_r1.md, --resume would call getNextPhaseRound()
 * → returns 2 (round+1) instead of 1 (disk_round). runSingleAgent then
 * looks for phase4a_output_r2.md, misses it, emits a spawn manifest, and
 * re-spawns a round that should have been post-validated.
 *
 * Fix: loadState() → syncTaskDraftState() scans disk and sets
 * phase4a_disk_round=1. getNextPhaseRound now returns 1, so
 * readExistingOutputIfReady finds phase4a_output_r1.md and short-circuits.
 *
 * We use spawnSync (same pattern as runPhaseCli.smoke.test.mjs) because
 * runPhaseCli catches all errors internally and calls process.exit(), which
 * would kill the vitest worker if called in-process.
 */
import { spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, it, expect, afterEach } from 'vitest'

const SKILL_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')

// A minimal phase4a draft.  The validators may reject it (journey synthesis
// table is absent), but that's fine — the core assertions only need the
// short-circuit to happen before any r2 manifest is written.
const MINIMAL_PHASE4A_DRAFT = `# QA Plan — phase4a

## Phase 4a Subcategory Draft

### Sample Subcategory
- <P1> Sample scenario
  - **Action:** Open the dossier from a Library card.
  - **Expected:** Dossier renders with all panels.

## Explicit Exclusions

1. Out-of-scope item one
2. Out-of-scope item two
`

function setupResumeFixture() {
  const runDir = mkdtempSync(join(tmpdir(), 'resume-loop-'))
  mkdirSync(join(runDir, 'drafts'), { recursive: true })
  mkdirSync(join(runDir, 'context'), { recursive: true })
  mkdirSync(join(runDir, 'eval'), { recursive: true })

  // Disk has r1 — agent already produced both the draft AND the agent-output
  // file in a prior session.
  // readExistingOutputIfReady checks <runDir>/phase4a_output_r1.md (NOT the
  // qa_plan draft), so both files must exist for the resume short-circuit.
  writeFileSync(join(runDir, 'drafts', 'qa_plan_phase4a_r1.md'), MINIMAL_PHASE4A_DRAFT)
  writeFileSync(join(runDir, 'phase4a_output_r1.md'), MINIMAL_PHASE4A_DRAFT)

  // assertPhasePrerequisites requires artifact_lookup to exist for phase4a.
  writeFileSync(
    join(runDir, 'context', 'artifact_lookup_TEST-RESUME-1.md'),
    '# Artifact Lookup\n\n| Artifact | Status |\n|---|---|\n| jira_issue_TEST-RESUME-1.md | present |\n'
  )

  // task.json: the bug state — round=0, disk_round=0, but disk has r1.
  // After the fix, syncTaskDraftState() will update phase4a_disk_round to 1
  // on load, so getNextPhaseRound returns 1 (not 2).
  const task = {
    feature_id: 'TEST-RESUME-1',
    primary_feature_id: 'TEST-RESUME-1',
    run_key: 'test-run-1',
    overall_status: 'in_progress',
    current_phase: 'phase_3_coverage_mapping',
    report_state: 'DRAFT_EXISTS',
    selected_mode: 'auto',
    requested_source_families: ['jira'],
    completed_source_families: ['jira'],
    has_supporting_artifacts: false,
    spawn_plan: [],
    artifacts: {},
    latest_draft_version: null,
    latest_draft_path: 'drafts/qa_plan_phase4a_r1.md',
    latest_draft_phase: 'phase4a',
    latest_review_version: null,
    latest_validation_version: null,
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
  writeFileSync(join(runDir, 'task.json'), JSON.stringify(task, null, 2))
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({
    run_key: 'test-run-1',
    blocking_issues: [],
    advisories: [],
    bypass_audit_log: [],
    spawn_history: [],
    updated_at: new Date().toISOString(),
  }, null, 2))

  return runDir
}

describe('resume loop — disk draft post-validation (bug fix)', () => {
  let runDir

  afterEach(() => {
    if (runDir) {
      rmSync(runDir, { recursive: true, force: true })
      runDir = undefined
    }
  })

  it('post-validates the on-disk r1 draft without emitting a spawn manifest', () => {
    runDir = setupResumeFixture()

    const result = spawnSync(
      process.execPath,
      ['scripts/lib/runPhase.mjs', 'phase4a', 'TEST-RESUME-1', runDir],
      {
        cwd: SKILL_ROOT,
        timeout: 20_000,
        env: { ...process.env, SPAWN_BRIDGE: 'orchestrator' },
      }
    )

    // Core assertion 1: no phantom r2 draft should be created.
    const draftsContents = readdirSync(join(runDir, 'drafts'))
    expect(draftsContents).toContain('qa_plan_phase4a_r1.md')
    expect(draftsContents).not.toContain('qa_plan_phase4a_r2.md')

    // Core assertion 2: no spawn manifest should be written.
    // With the bug: OrchestratorSpawnSignal fires → .orch-phase4a-*-manifest.json appears.
    // With the fix: readExistingOutputIfReady short-circuits → no manifest.
    const filesInRunDir = readdirSync(runDir)
    const manifestFiles = filesInRunDir.filter(
      (n) => n.startsWith('.orch-') && n.endsWith('-manifest.json')
    )
    expect(manifestFiles).toEqual([])

    // If validators also passed (exit 0), phase4a_round should be updated to 1.
    if (result.status === 0) {
      const taskAfter = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
      expect(taskAfter.phase4a_round).toBe(1)
    }
  })
})
