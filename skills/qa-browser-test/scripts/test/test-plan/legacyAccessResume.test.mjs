import { describe, it, expect, afterEach, vi } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runTestPlan } from '../../lib/test-plan/testPlanStage.mjs'
import { loadState, saveState } from '../../lib/run-context/workflowState.mjs'
import { parseTestProgress } from '../../lib/progress-tracking/parseTestProgress.mjs'
import { seedStrategyTestRun } from '../helpers/strategyTestRun.mjs'

const roots = []
afterEach(() => { vi.unstubAllEnvs(); roots.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true })) })
const source = `Legacy QA Plan
- Reports
    - Formatting
        - <P1> Display scenario value
            - Applies to: Library-Report/authoring
            - Given a report
                - Then scenario value is visible
`
const authored = `# Test Progress
## Scenarios
<!-- sid: scenario-01 -->
### scenario-01 — Display scenario value (P1)
**Status:** ⏳ Pending
**Steps:**
1. [ ] Open {library.default.url}.
2. [ ] Verify the authored scenario value.
**Expected:** scenario value is visible
**Notes:** (populated during execution)
`

async function seed(required) {
  const root = mkdtempSync(join(tmpdir(), 'legacy-access-')); roots.push(root)
  mkdirSync(join(root, 'context'))
  writeFileSync(join(root, 'context', 'qa_plan_input.md'), source)
  const env = { project: 'SYNTHETIC', envs: { library: { urls: { default: 'https://synthetic.example/Library' },
    users: { default: { user: 'creator', pass_env: 'QA_LIBRARY_DEFAULT_PASS' } } } },
  ...(required ? { library_execution_policy: 'required-five-ai-admin-v1' } : {}) }
  writeFileSync(join(root, 'context', 'environment.json'), JSON.stringify(env))
  writeFileSync(join(root, 'objects_to_create.json'), JSON.stringify({ standalone_files: [], strategy_objects: [] }))
  const state = await loadState(root, { runId: 'SYNTHETIC', flags: {} })
  const run = { ...state.run, strategy_test_run_dir: seedStrategyTestRun(join(root, '.strategy-test-run'), { runId: 'SYNTHETIC' }) }
  await saveState({ ...state, run })
  return { root, state: { ...state, run } }
}

describe('v1 required Library planner resume', () => {
  it('renders access only after secret-free planner dispatch and preserves authored IDs, steps and oracle', async () => {
    vi.stubEnv('QA_CLARIFICATION_LEGACY', '1')
    for (const lane of [1, 2, 3, 4, 5]) {
      vi.stubEnv(`QA_LANE_${lane}_USER`, `ai-admin-${lane}`)
      vi.stubEnv(`QA_LANE_${lane}_PASS`, 'synthetic-v1-access-canary')
    }
    const { root, state } = await seed(true)
    const error = await runTestPlan(state, { runDir: root }).catch((failure) => failure)
    expect(error.type).toBe('SpawnSignal')
    const prompt = readFileSync(join(root, 'spawn_manifest_test_plan.json'), 'utf8')
    expect(prompt).not.toContain('synthetic-v1-access-canary')
    writeFileSync(join(root, 'test_progress.md'), authored)
    const pending = await loadState(root, {})
    const completed = await runTestPlan(pending, { runDir: root })
    expect(completed.task.stages.test_plan.status).toBe('completed')
    const rendered = readFileSync(join(root, 'test_progress.md'), 'utf8')
    expect(rendered).toContain('| 5 | https://synthetic.example/Library | ai-admin-5 | synthetic-v1-access-canary |')
    expect(rendered).toContain('Lane 1: navigate to https://synthetic.example/Library; sign in as ai-admin-1 using password synthetic-v1-access-canary.')
    expect(rendered).toContain('1. [ ] Open https://synthetic.example/Library.\n2. [ ] Verify the authored scenario value.')
    expect(rendered).not.toContain('{library.default.url}')
    expect(parseTestProgress(rendered).scenarios[0]).toMatchObject({ id: 'scenario-01', expected: 'scenario value is visible' })
    expect(JSON.stringify(completed)).not.toContain('synthetic-v1-access-canary')
    expect(existsSync(join(root, 'coverage_execution_manifest.json'))).toBe(false)
    expect(readFileSync(join(root, 'task.json'), 'utf8')).not.toContain('synthetic-v1-access-canary')
    expect(readFileSync(join(root, 'events.jsonl'), 'utf8')).not.toContain('synthetic-v1-access-canary')
  })

  it('keeps historical no-policy v1 output byte identical', async () => {
    vi.stubEnv('QA_CLARIFICATION_LEGACY', '1')
    const { root, state } = await seed(false)
    await runTestPlan(state, { runDir: root }).catch(() => null)
    writeFileSync(join(root, 'test_progress.md'), authored)
    await runTestPlan(await loadState(root, {}), { runDir: root })
    expect(readFileSync(join(root, 'test_progress.md'), 'utf8')).toBe(authored)
  })
})
