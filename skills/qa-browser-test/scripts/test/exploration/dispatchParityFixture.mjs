import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { buildV3Manifest } from '../../lib/coverage-contract/executionContractV3.mjs'
import { projectV3Scenarios } from '../../lib/coverage-contract/v3DispatchProjection.mjs'
import { defaultTask } from '../../lib/run-context/workflowState.mjs'
import { defaultRun } from '../../lib/run-context/runIdentity.mjs'
import { seedStrategyTestRun } from '../helpers/strategyTestRun.mjs'

export const PUBLIC_INVARIANT_TEXT = 'The copied group keeps its target association.'
export const PUBLIC_CAPTURE = Object.freeze({
  c3Enabled: true,
  cliVersion: '0.1.8',
  probed_at: '2026-09-24T00:00:00.000Z',
})

export const PUBLIC_INVARIANTS_DOC = {
  invariants: [{
    inv_id: 'inv-copy-parity',
    pattern_id: 'xf_target_parity',
    invariant_index: 0,
    invariant_text: PUBLIC_INVARIANT_TEXT,
    operation_class: ['', 'copy'],
  }],
}

const campaign = {
  id: 'campaign_00000001',
  display_id: 'CMP-1',
  priority: 'P0',
  risk_refs: [],
  fixture: 'shared-fixture',
  fixture_binding: 'bound',
  setup_ref: null,
  route: 'browser',
  status: 'pending',
  scenario_titles: ['Copy a group'],
  required_initial_state: [],
  state_mutations: [],
  reset_strategy: { kind: 'none', evidence_ref: null },
  idempotent: true,
  depends_on: [],
  must_run_in_order: false,
  master: {
    surface: 'Library-Report',
    mode: 'authoring',
    selection_reason: 'fixture',
    rejected_coordinates: [],
  },
  canaries: [],
  checks: [{
    id: 'check_00000001',
    display_id: 'CHK-1',
    action_kind: 'ui',
    oracle_kind: 'state',
    action: 'In authoring mode, copy the group',
    oracle: 'The group is copied',
    values: [],
  }],
}

const legacyProgress = `# Test Progress — PARITY-PUBLIC

## Scenarios

### scenario-01 — Copy Group (P1)
**Status:** ⏳ Pending
**Steps:**
1. [ ] In authoring mode, copy the group

**Expected:** The group is copied.
**Notes:** none
`

const completedBeforeExecution = [
  'init', 'dependency_classification', 'profile_collection', 'test_plan', 'review',
  'user_plan_approval', 'object_creation',
]

const v3Manifest = () => buildV3Manifest({
  execution_contract_schema_version: 1,
  browser_coverage_contract_version: 3,
  feature_id: 'PARITY-PUBLIC',
  plan_sha256: 'fixture-plan-sha',
  knowledge_feedback: [],
  manual_gates: [],
  deferred_coverage: [],
  id_migrations: [],
  campaigns: [campaign],
})

export function seedPublicDispatchRun(runDir, version) {
  mkdirSync(join(runDir, 'context'), { recursive: true })
  const manifest = version === 'v3' ? v3Manifest() : null
  const baseTask = defaultTask('PARITY-PUBLIC', '/plan.md', null, {})
  const task = {
    ...baseTask,
    scenarios: manifest ? projectV3Scenarios(manifest) : baseTask.scenarios,
  }
  for (const stage of completedBeforeExecution) task.stages[stage].status = 'completed'
  const run = {
    ...defaultRun('PARITY-PUBLIC'),
    strategy_test_run_dir: seedStrategyTestRun(join(runDir, '.strategy-test-run')),
    capture: PUBLIC_CAPTURE,
    probes: { c2Enabled: true, reason: 'operator opt-in' },
  }
  writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))
  writeFileSync(join(runDir, 'run.json'), JSON.stringify(run))
  writeFileSync(join(runDir, 'invariants.json'), JSON.stringify(PUBLIC_INVARIANTS_DOC))
  writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({
    project: 'PARITY-PUBLIC',
    headless: true,
    url: 'https://library.test',
    envs: {},
  }))
  if (manifest) {
    writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify(manifest))
    return { unitId: manifest.execution_units[0].unit_id }
  }
  writeFileSync(join(runDir, 'test_progress.md'), legacyProgress)
  writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({
    standalone_files: [],
    strategy_objects: [],
  }))
  return { unitId: 'scenario-01' }
}
