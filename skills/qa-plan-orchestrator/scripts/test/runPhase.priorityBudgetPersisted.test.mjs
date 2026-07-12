/**
 * Task 2.3 — priority budget persisted to task.json after phase 3.
 *
 * Spec §3: the priority budget is computed deterministically by script once
 * the coverage ledger is finished (phase 2.5/3), then written to task.json so
 * it can be injected into the 4a/4b prompts and enforced (tolerance-banded)
 * at phase 6.
 *
 * Harness modeled on resumeLoop.test.mjs: spawnSync against the real CLI
 * entrypoint (runPhaseCli catches errors and calls process.exit(), which
 * would kill the vitest worker if invoked in-process), with a fixture run
 * dir that already has the phase-3 cached-output marker (phase3_output.md)
 * so runSingleAgent short-circuits without needing a live agent spawn — the
 * run falls straight through to postValidatePhase3.
 */
import { spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, it, expect, afterEach } from 'vitest'

const SKILL_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')

// 3 data rows under the 5-column Scenario Mapping Table header (matches the
// header validateCoverageLedger/extractTableRows expect — see
// qaPlanValidators.mjs and coverageLedger.mjs).
const LEDGER_WITH_THREE_ROWS = `# Coverage Ledger

## Scenario Mapping Table
| scenario id | mapped candidate | mapped capability | recommended section | priority |
| --- | --- | --- | --- | --- |
| S1 | C1 | Open dashboard | EndToEnd | P1 |
| S2 | C2 | Save draft | EndToEnd | P1 |
| S3 | C3 | Error recovery | Error Handling / Recovery | P2 |

## Coverage Distribution Summary
- candidate_count: 3

## Explicit Exclusions
- none
`

function setupPhase3Fixture(featureId) {
  const runDir = mkdtempSync(join(tmpdir(), 'phase3-budget-'))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  mkdirSync(join(runDir, 'drafts'), { recursive: true })
  mkdirSync(join(runDir, 'eval'), { recursive: true })

  // Cached-output marker: both the isPhase3ResumeAfterDispatch resume signal
  // and the runSingleAgent cached-output file share this path, so the CLI
  // short-circuits straight to post-validation without spawning an agent.
  writeFileSync(join(runDir, 'phase3_output.md'), 'phase3 complete\n')

  writeFileSync(
    join(runDir, 'context', `coverage_ledger_${featureId}.md`),
    LEDGER_WITH_THREE_ROWS
  )

  // assertPhasePrerequisites requires artifact_lookup to exist for phase3.
  writeFileSync(
    join(runDir, 'context', `artifact_lookup_${featureId}.md`),
    '# Artifact Lookup\n\n| Artifact | Status |\n|---|---|\n| coverage_ledger.md | present |\n'
  )

  const task = {
    feature_id: featureId,
    primary_feature_id: featureId,
    run_key: 'test-run-budget-1',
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
  writeFileSync(join(runDir, 'task.json'), JSON.stringify(task, null, 2))
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({
    run_key: 'test-run-budget-1',
    wiki_knowledge_slugs: [],
    blocking_issues: [],
    advisories: [],
    bypass_audit_log: [],
    spawn_history: [],
    updated_at: new Date().toISOString(),
  }, null, 2))

  return runDir
}

describe('priority budget persisted to task.json after phase 3', () => {
  let runDir

  afterEach(() => {
    if (runDir) {
      rmSync(runDir, { recursive: true, force: true })
      runDir = undefined
    }
  })

  it('writes task.json.priority_budget.budget = ledgerRows + spineDimensionValues (spine absent -> 0)', () => {
    const featureId = 'TEST-BUDGET-1'
    runDir = setupPhase3Fixture(featureId)

    const result = spawnSync(
      process.execPath,
      ['scripts/lib/runPhase.mjs', 'phase3', featureId, runDir],
      {
        cwd: SKILL_ROOT,
        timeout: 20_000,
        env: { ...process.env, SPAWN_BRIDGE: 'orchestrator' },
      }
    )

    expect(result.status, `stdout:\n${result.stdout}\nstderr:\n${result.stderr}`).toBe(0)

    const taskAfter = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    expect(taskAfter.priority_budget).toBeDefined()
    // 3 ledger rows + 0 spine dimension values (coverage_spine.json absent — phase 2.5 is Milestone ④)
    expect(taskAfter.priority_budget.budget).toBe(3)
    expect(taskAfter.priority_budget.count_at_phase3).toBe(3)
    expect(taskAfter.priority_budget.formula).toMatch(/ledgerRows \+ spineDimensionValues/)
  })

  it('adds spine dimension values into the budget when coverage_spine.json is present', () => {
    const featureId = 'TEST-BUDGET-2'
    runDir = setupPhase3Fixture(featureId)
    // Run-dir root, not context/ — matches the phase 2.5 writer's contract
    // (docs/2026-07-11-qa-plan-structural-coverage/items/001-plan.md:2340,
    // Task 4.5: `const spinePath = join(runDir, 'coverage_spine.json')`).
    writeFileSync(join(runDir, 'coverage_spine.json'), JSON.stringify({
      dimensions: [{ values: ['Library-Report', 'Library-Dashboard'] }, { values: ['Workstation-Report'] }],
    }))

    const result = spawnSync(
      process.execPath,
      ['scripts/lib/runPhase.mjs', 'phase3', featureId, runDir],
      {
        cwd: SKILL_ROOT,
        timeout: 20_000,
        env: { ...process.env, SPAWN_BRIDGE: 'orchestrator' },
      }
    )

    expect(result.status, `stdout:\n${result.stdout}\nstderr:\n${result.stderr}`).toBe(0)

    const taskAfter = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    // 3 ledger rows + 3 spine dimension values
    expect(taskAfter.priority_budget.budget).toBe(6)
  })
})
