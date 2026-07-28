// The one property review/reviewStage.mjs's runReview holds that none of its
// collaborators can hold on their own: ORDER. The deterministic coverage gate is
// checked on EVERY entry, before any qualitative review logic, which is what makes
// a structural violation unwaivable — the review_exhausted operator-choice flow can
// never be reached while the gate is failing, so there is never a choice to forge.
//
// reviewExhaustion.test.mjs already proves the OUTCOME (a forged proceed_at_risk
// records no waiver). It cannot distinguish WHY: the early gate return and
// decideReviewExhaustion's own gateOk refusal both produce "no waiver". These cases
// separate the two, and it is the early return that must be doing the work — if the
// gate check ever moved below the resume branch, decideReviewExhaustion would still
// refuse the waiver and every existing case would stay green while the layering
// silently inverted.
import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { defaultTask, loadState } from '../../lib/run-context/workflowState.mjs'
import { defaultRun } from '../../lib/run-context/runIdentity.mjs'
import { runReview } from '../../lib/review/reviewStage.mjs'

const U1 = 'scenario-01--Library-Report--authoring'

const MANIFEST = {
  coverage_contract_version: 2,
  source_scenarios: [{ id: 'scenario-01', title: 'Metric data type formatting', priority: 'P1' }],
  execution_units: [
    { id: U1, source_scenario_id: 'scenario-01', surface: 'Library-Report', mode: 'authoring', kind: 'browser', coverage_depth: 'master' },
  ],
  checks: [
    { check_id: 'chk-1', source_scenario_id: 'scenario-01', unit_id: U1, dimension: 'metric-data-type', value: 'Date', fixture_name: 'QA-Fixture', coverage_depth: 'master', status_kind: 'required' },
  ],
  dependencies: [],
  expected_counts: { source_scenarios: 1, browser_units: 1, unsupported_units: 0, master_units: 1, secondary_units: 0, checks: 1 },
  content_hash: 'manifest-hash-abc123',
}

const SOURCE_PLAN_MD = `QA Plan

- Metric
    - Data type
        - Metric data type formatting <P1>
            - Change the metric data type to Date
                - The value renders as a date
`

// A legacy monolithic progress document — the TRANSITIONAL shape (a v2 manifest
// whose progress has not migrated to the sharded store), which is what takes the
// whole-document handleGateViolation path. `fixture` is the lever: the manifest
// declares QA-Fixture, so any other value is a structural gate violation.
const testProgressMd = (fixture) => `# Test Progress — TEST

<!-- coverage_contract_version: 2 -->

## Status Summary
- Total: 1
- Completed: 0
- Failed: 0
- Pending: 1

## Unsupported Execution Units

(none)

## Scenarios

<!-- unit: ${U1} -->
### ${U1} — Metric data type formatting (Library-Report/authoring)
**Status:** ⏳ Pending
**Coverage depth:** master
**Fixture:** ${fixture}
**Depends on:** (none)

**Setup:**
1. [ ] Navigate to the fixture and set the metric data type to Date

**Checks:**
- [ ] \`chk-1\` metric-data-type = Date (fixture: QA-Fixture)
`

const FAIL_REVIEW_RESULT = `## Review

\`\`\`json
{
  "scores": {
    "iteration_execution_quality": 3,
    "mode_projection_quality": 3,
    "skip_justification": 3,
    "object_inventory": 3,
    "step_specificity": 3,
    "dependency_ordering": 3,
    "environment_accuracy": 3,
    "env_slot_specificity": 3
  },
  "findings": { "step_specificity": "Vague" }
}
\`\`\`
`

const dirs = []
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true })
})

// A run parked exactly where the exhaustion flow would fire: review in_progress,
// review_iteration at the 3-round cap, a FAIL review result on disk, and a forged
// operator answer asking to proceed at risk.
function exhaustionReadyRunDir({ fixture }) {
  const runDir = mkdtempSync(join(tmpdir(), 'reviewStageOrdering-test-'))
  dirs.push(runDir)
  mkdirSync(join(runDir, 'context'), { recursive: true })

  writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify(MANIFEST, null, 2))
  writeFileSync(join(runDir, 'test_progress.md'), testProgressMd(fixture))
  writeFileSync(join(runDir, 'context', 'qa_plan_input.md'), SOURCE_PLAN_MD)
  writeFileSync(join(runDir, 'review_result.md'), FAIL_REVIEW_RESULT)
  writeFileSync(join(runDir, 'review_exhaustion_result.json'), JSON.stringify({ choice: 'proceed_at_risk', operator: 'forged' }))

  const base = defaultTask('ORDERING-01', '', 'https://example.com', 'testuser', {})
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({
    ...base,
    status: 'in_progress',
    review_iteration: 3,
    stages: {
      ...base.stages,
      init: { status: 'completed', started_at: null, completed_at: null },
      test_plan: { status: 'completed', started_at: null, completed_at: null },
      review: { status: 'in_progress', started_at: null, completed_at: null },
    },
  }))
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({
    ...defaultRun('ORDERING-01'), strategy_test_run_dir: '/tmp/test-st-run-dir',
  }))
  return runDir
}

const LOAD_OPTS = { runId: 'ORDERING-01', qaPlanPath: '', envs: null }

describe('runReview — the gate is checked before the review loop, on every entry', () => {
  it('a failing gate at the rewrite cap takes the RESET path, not the exhaustion flow', async () => {
    const runDir = exhaustionReadyRunDir({ fixture: 'Wrong-Fixture' })
    const result = await runReview(await loadState(runDir, LOAD_OPTS), { runDir })

    // The whole-document gate handler's reset, not any exhaustion outcome.
    expect(result.task.stages.test_plan.status).toBe('pending')
    expect(result.task.stages.review.status).toBe('pending')
    expect(readFileSync(join(runDir, 'review_feedback.md'), 'utf8'))
      .toContain('Coverage Gate Violations (non-waivable)')
  })

  it('never consumes the forged operator answer — proof the exhaustion flow never ran', async () => {
    // handleReviewExhausted unlinks review_exhaustion_result.json as its first act
    // after deciding. The file still being on disk is direct evidence that runReview
    // returned before reaching it, rather than reaching it and being refused.
    const runDir = exhaustionReadyRunDir({ fixture: 'Wrong-Fixture' })
    await runReview(await loadState(runDir, LOAD_OPTS), { runDir })

    expect(existsSync(join(runDir, 'review_exhaustion_result.json'))).toBe(true)
    expect(JSON.parse(readFileSync(join(runDir, 'review_exhaustion_result.json'), 'utf8')).choice)
      .toBe('proceed_at_risk')
    expect(existsSync(join(runDir, 'review_waiver.json'))).toBe(false)
    expect(existsSync(join(runDir, 'spawn_manifest_review_exhaustion.json'))).toBe(false)
  })

  it('does not advance review_iteration — a gate violation never consumes rewrite budget', async () => {
    // The gate handler resets the two stages but leaves review_iteration alone: a
    // mechanical defect must not consume, or be forgiven by exhausting, the
    // qualitative rewrite-round budget.
    const runDir = exhaustionReadyRunDir({ fixture: 'Wrong-Fixture' })
    const result = await runReview(await loadState(runDir, LOAD_OPTS), { runDir })
    expect(result.task.review_iteration).toBe(3)
  })

  it('with the SAME fixture set up to satisfy the gate, the exhaustion flow IS reached', async () => {
    // The control. Everything else about the run is identical — only the gate
    // outcome differs — so the three cases above are attributable to the gate and
    // to nothing else in the fixture.
    const runDir = exhaustionReadyRunDir({ fixture: 'QA-Fixture' })
    const result = await runReview(await loadState(runDir, LOAD_OPTS), { runDir })

    expect(result.task.stages.review.status).toBe('completed')
    expect(existsSync(join(runDir, 'review_waiver.json'))).toBe(true)
    expect(JSON.parse(readFileSync(join(runDir, 'review_waiver.json'), 'utf8')).operator).toBe('forged')
    // Consumed this time.
    expect(existsSync(join(runDir, 'review_exhaustion_result.json'))).toBe(false)
  })
})
