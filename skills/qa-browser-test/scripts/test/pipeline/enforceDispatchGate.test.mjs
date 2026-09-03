// Enforce wiring: the machine-owned v3 contract replaces Stage-3 planner expansion.
// The real subprocess must freeze the v3 manifest, project semantic execution units
// into task state, and complete test_plan without creating a legacy/v2 progress store.
import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { spawnResilient } from '../../../../../test-support/spawnResilient.mjs'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { defaultTask } from '../../lib/run-context/workflowState.mjs'
import { defaultRun } from '../../lib/run-context/runIdentity.mjs'
import { seedStrategyTestRun } from '../helpers/strategyTestRun.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const RUNSTAGE_PATH = resolve(SCRIPT_DIR, '../../lib/pipeline/runStage.mjs')
const NODE = process.execPath

const PLAN_TEXT = '# BCIN-9999 — QA Plan (final)\n\nNo Iterates: members — v3 comes from the sidecar.\n'
const PLAN_SHA = createHash('sha256').update(PLAN_TEXT).digest('hex')

function campaign(n) {
  return {
    id: `campaign_${String(n).padStart(8, '0')}`, display_id: `CMP-${n}`, priority: 'P0',
    risk_refs: [], fixture: 'RPT_Fixture_A', fixture_binding: 'bound', setup_ref: null,
    route: 'browser', status: 'pending', scenario_titles: [`Scenario ${n}`],
    required_initial_state: [], state_mutations: [],
    reset_strategy: { kind: 'none', evidence_ref: null },
    idempotent: true, depends_on: [], must_run_in_order: false,
    master: {
      surface: 'Library-Report', mode: 'authoring', selection_reason: 'evidence-named surface',
      rejected_coordinates: [],
    },
    canaries: [], checks: [{
      id: `check_${String(n).padStart(8, '0')}`, display_id: `CHK-${n}`,
      action_kind: 'ui', oracle_kind: 'state', action: `perform action ${n}`, oracle: `observe result ${n}`,
      values: [{ dimension: 'data-type', executed: 'Number', claims: ['BigDecimal'] }],
    }],
  }
}

function mandatoryCanary(surface) {
  return {
    surface,
    mode: 'view',
    kind: 'mandatory',
    unlock_when: 'master_pass',
    evidence_ref: 'evidence/canary.md',
  }
}

function budgetCanary(surface) {
  return {
    surface,
    mode: 'view',
    kind: 'budget',
    unlock_when: 'master_pass',
    evidence_ref: 'evidence/budget-canary.md',
  }
}

function contractFixture(campaigns) {
  return {
    execution_contract_schema_version: 1, browser_coverage_contract_version: 3,
    feature_id: 'BCIN-9999', plan_sha256: PLAN_SHA,
    knowledge_feedback: [], campaigns, manual_gates: [], deferred_coverage: [], id_migrations: [],
  }
}

function seedEnforceRunDir(runId) {
  const runDir = mkdtempSync(join(tmpdir(), 'gate-'))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'context', 'qa_plan_input.md'), PLAN_TEXT)
  writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({ project: 'CC-ENFORCE-GATE', envs: {} }))
  writeFileSync(join(runDir, 'context', 'qa_execution_contract.json'), JSON.stringify(contractFixture([campaign(1)])))

  const baseTask = defaultTask(runId, '', null, {})
  const task = {
    ...baseTask,
    status: 'in_progress',
    stages: { ...baseTask.stages, init: { status: 'completed', started_at: null, completed_at: null } },
  }
  writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({ ...defaultRun(runId), strategy_test_run_dir: seedStrategyTestRun(join(runDir, '.strategy-test-run'), { runId }) }))
  return runDir
}

function runStage(runDir, stage, mode, extraEnv = {}) {
  return spawnResilient(NODE, [RUNSTAGE_PATH, stage, runDir], {
    env: { ...process.env, QA_EXECUTION_CONTRACT_MODE: mode, QA_CLARIFICATION_LEGACY: '1', ...extraEnv },
    encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
  })
}

describe('runStage test_plan — enforce-mode v3 projection', () => {
  it('rejects a conflicting resume selector before a pre-execution stage runs', { timeout: 45000 }, () => {
    const runDir = seedEnforceRunDir('CC-ENFORCE-SCOPE-CONFLICT')
    try {
      const taskPath = join(runDir, 'task.json')
      const task = JSON.parse(readFileSync(taskPath, 'utf8'))
      task.flags = { ...task.flags, scenario_filter: 'priority:P0' }
      writeFileSync(taskPath, JSON.stringify(task))

      const resumed = runStage(runDir, 'test_plan', 'enforce', { SCENARIO_FILTER: 'priority:P1' })

      expect(resumed.status).not.toBe(0)
      expect(resumed.stderr).toMatch(/conflicts with frozen execution scope request/i)
      expect(JSON.parse(readFileSync(taskPath, 'utf8')).stages.test_plan.status).toBe('pending')
      expect(existsSync(join(runDir, 'coverage_execution_manifest.json'))).toBe(false)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('completes from the frozen v3 manifest with semantic task units and no legacy/v2 progress store', { timeout: 45000 }, () => {
    const runDir = seedEnforceRunDir('CC-ENFORCE-GATE')
    try {
      const result = runStage(runDir, 'test_plan', 'enforce')

      expect(result.status).toBe(0)

      const manifestPath = join(runDir, 'coverage_execution_manifest.json')
      expect(existsSync(manifestPath)).toBe(true)
      const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
      expect(manifest.coverage_contract_version).toBe(3)

      const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
      expect(task.stages.test_plan.status).toBe('completed')
      expect(task.scenarios.map((scenario) => scenario.id)).toEqual(['campaign_00000001:master'])
      expect(task.scenarios[0]).toMatchObject({ priority: 'P0', status: 'pending', testable: true })

      // v3 dispatch reads the frozen manifest directly; no v1/v2 progress
      // projection is created.
      expect(existsSync(join(runDir, 'test_progress'))).toBe(false)
      expect(existsSync(join(runDir, 'test_progress.md'))).toBe(false)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('revalidates frozen v3 bytes before an idempotent test-plan resume', { timeout: 85000 }, () => {
    const runDir = seedEnforceRunDir('CC-ENFORCE-RESUME-INTEGRITY')
    try {
      expect(runStage(runDir, 'test_plan', 'enforce').status).toBe(0)
      const manifestPath = join(runDir, 'coverage_execution_manifest.json')
      const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
      manifest.execution_units[0].priority = 'P3'
      writeFileSync(manifestPath, JSON.stringify(manifest))

      const resumed = runStage(runDir, 'test_plan', 'enforce')
      expect(resumed.status).not.toBe(0)
      expect(resumed.stderr).toMatch(/content_hash.*mismatch|integrity/i)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('completes review from the validated machine-owned contract without spawning a legacy plan reviewer', { timeout: 85000 }, () => {
    const runDir = seedEnforceRunDir('CC-ENFORCE-REVIEW')
    try {
      expect(runStage(runDir, 'test_plan', 'enforce').status).toBe(0)
      const review = runStage(runDir, 'review', 'enforce')
      expect(review.status).toBe(0)
      const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
      expect(task.stages.review.status).toBe('completed')
      expect(existsSync(join(runDir, 'spawn_manifest_review.json'))).toBe(false)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('never skips legacy review from a frozen v3 artifact after rollout switches to off', { timeout: 85000 }, () => {
    const runDir = seedEnforceRunDir('CC-ENFORCE-REVIEW-ROLLBACK')
    try {
      expect(runStage(runDir, 'test_plan', 'enforce').status).toBe(0)
      const review = runStage(runDir, 'review', 'off')
      expect(review.status).not.toBe(0)
      expect(review.stdout).not.toMatch(/SPAWN_MANIFEST/)
      expect(review.stderr).toMatch(/rollout mode.*off|fresh run/i)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('binds Stage 4.5 approval to the immutable v3 manifest digest', { timeout: 165000 }, () => {
    const runDir = seedEnforceRunDir('CC-ENFORCE-APPROVAL')
    try {
      expect(runStage(runDir, 'test_plan', 'enforce').status).toBe(0)
      expect(runStage(runDir, 'review', 'enforce').status).toBe(0)

      const dispatched = runStage(runDir, 'user_plan_approval', 'enforce')
      expect(dispatched.status, dispatched.stderr).toBe(0)
      const manifestPath = dispatched.stdout.match(/SPAWN_MANIFEST: (.+)/)?.[1]?.trim()
      const approvalManifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
      expect(approvalManifest.snapshot_path).toBe(join(runDir, 'coverage_execution_manifest.json'))
      expect(approvalManifest.snapshot_sha256).toMatch(/^[a-f0-9]{64}$/)

      writeFileSync(join(runDir, 'user_approval_result.json'), JSON.stringify({
        approved: true,
        snapshot_sha256: approvalManifest.snapshot_sha256,
      }))
      const approved = runStage(runDir, 'user_plan_approval', 'enforce')
      expect(approved.status, approved.stderr).toBe(0)
      const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
      expect(task.stages.user_plan_approval.status).toBe('completed')
      expect(task.user_plan_approved_snapshot_sha256).toBe(approvalManifest.snapshot_sha256)
      expect(existsSync(join(runDir, 'user_approval_result.json'))).toBe(true)
      const approvalGates = readFileSync(join(runDir, 'trace.jsonl'), 'utf8').trim().split('\n').map(JSON.parse)
        .filter((row) => row.kind === 'gate' && row.stage === 'user_plan_approval')
      expect(approvalGates).toContainEqual(expect.objectContaining({
        gate: 'user_plan_approval_snapshot', verdict: 'pass',
      }))
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('refuses approval when frozen v3 manifest bytes no longer match its content hash', { timeout: 125000 }, () => {
    const runDir = seedEnforceRunDir('CC-ENFORCE-TAMPERED-APPROVAL')
    try {
      expect(runStage(runDir, 'test_plan', 'enforce').status).toBe(0)
      expect(runStage(runDir, 'review', 'enforce').status).toBe(0)

      const manifestPath = join(runDir, 'coverage_execution_manifest.json')
      const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
      manifest.execution_units[0].priority = 'P3'
      writeFileSync(manifestPath, JSON.stringify(manifest))

      const approval = runStage(runDir, 'user_plan_approval', 'enforce')
      expect(approval.status).not.toBe(0)
      expect(approval.stderr).toMatch(/content_hash.*mismatch|integrity/i)
      expect(existsSync(join(runDir, 'spawn_manifest_user_approval.json'))).toBe(false)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('never launches v3 approval after rollout switches to shadow', { timeout: 85000 }, () => {
    const runDir = seedEnforceRunDir('CC-ENFORCE-APPROVAL-ROLLBACK')
    try {
      expect(runStage(runDir, 'test_plan', 'enforce').status).toBe(0)
      const taskPath = join(runDir, 'task.json')
      const task = JSON.parse(readFileSync(taskPath, 'utf8'))
      task.stages.review.status = 'completed'
      writeFileSync(taskPath, JSON.stringify(task))

      const approval = runStage(runDir, 'user_plan_approval', 'shadow')
      expect(approval.status).not.toBe(0)
      expect(approval.stdout).not.toMatch(/SPAWN_MANIFEST/)
      expect(approval.stderr).toMatch(/rollout mode.*shadow|fresh run/i)
      expect(existsSync(join(runDir, 'spawn_manifest_user_approval.json'))).toBe(false)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('dispatches the P0 master, then its mandatory canary before a P2 master after pass evidence', { timeout: 285000 }, () => {
    const runDir = seedEnforceRunDir('CC-ENFORCE-EXECUTION')
    try {
      const sidecarPath = join(runDir, 'context', 'qa_execution_contract.json')
      const contract = contractFixture([
        { ...campaign(1), canaries: [mandatoryCanary('WebStation-Report')] },
        { ...campaign(2), priority: 'P2', canaries: [budgetCanary('Mobile-Report')] },
      ])
      contract.knowledge_feedback = [{
        probe_id: 'probe_00000001', display_id: 'FB-1', fixture: 'RPT_Fixture_A',
        capability: 'author-fixture', evidence_required: ['surface', 'route', 'status', 'result_ref'],
        targets: ['strategy-object-inventory'],
      }]
      writeFileSync(sidecarPath, JSON.stringify(contract))
      expect(runStage(runDir, 'test_plan', 'enforce').status).toBe(0)
      expect(runStage(runDir, 'review', 'enforce').status).toBe(0)

      const taskPath = join(runDir, 'task.json')
      const task = JSON.parse(readFileSync(taskPath, 'utf8'))
      for (const stage of ['user_plan_approval', 'object_creation']) task.stages[stage].status = 'completed'
      writeFileSync(taskPath, JSON.stringify(task))

      const first = runStage(runDir, 'execution', 'enforce')
      expect(first.status, first.stderr).toBe(0)
      const firstManifestPath = first.stdout.match(/SPAWN_MANIFEST: (.+)/)?.[1]?.trim()
      expect(firstManifestPath).toBeTruthy()
      const firstManifest = JSON.parse(readFileSync(firstManifestPath, 'utf8'))
      const firstUnitId = firstManifest.requests[0].scenario_id
        ?? firstManifest.requests[0].dispatch.env.QA_BROWSER_UNIT_ID
      expect(firstUnitId).toBe('campaign_00000001:master')

      const masterDir = join(runDir, 'scenarios', 'campaign_00000001:master')
      mkdirSync(masterDir, { recursive: true })
      writeFileSync(join(masterDir, 'result.json'), JSON.stringify({
        scenario_id: 'campaign_00000001:master',
        status: 'pass',
        steps_total: 1,
        steps_pass: 1,
        evidence: { observed: 'master checks passed' },
      }))

      const second = runStage(runDir, 'execution', 'enforce')
      expect(second.status, second.stderr).toBe(0)
      const secondManifestPath = second.stdout.match(/SPAWN_MANIFEST: (.+)/)?.[1]?.trim()
      const secondManifest = JSON.parse(readFileSync(secondManifestPath, 'utf8'))
      const secondUnitId = secondManifest.requests[0].scenario_id
        ?? secondManifest.requests[0].dispatch.env.QA_BROWSER_UNIT_ID
      expect(secondUnitId).toBe('campaign_00000001:canary:mandatory:WebStation-Report:view')
      expect(secondUnitId).not.toBe('campaign_00000002:master')

      const canaryDir = join(runDir, 'scenarios', secondUnitId)
      mkdirSync(canaryDir, { recursive: true })
      writeFileSync(join(canaryDir, 'result.json'), JSON.stringify({
        scenario_id: secondUnitId,
        status: 'pass',
        evidence: { observed: 'mandatory canary passed' },
      }))
      const third = runStage(runDir, 'execution', 'enforce')
      expect(third.status, third.stderr).toBe(0)
      const thirdManifestPath = third.stdout.match(/SPAWN_MANIFEST: (.+)/)?.[1]?.trim()
      const thirdManifest = JSON.parse(readFileSync(thirdManifestPath, 'utf8'))
      const thirdUnitId = thirdManifest.requests[0].scenario_id
        ?? thirdManifest.requests[0].dispatch.env.QA_BROWSER_UNIT_ID
      expect(thirdUnitId).toBe('campaign_00000002:master')

      const p2Dir = join(runDir, 'scenarios', thirdUnitId)
      mkdirSync(p2Dir, { recursive: true })
      writeFileSync(join(p2Dir, 'result.json'), JSON.stringify({
        scenario_id: thirdUnitId,
        status: 'pass',
        evidence: { observed: 'P2 checks passed' },
        knowledge_feedback_attempts: [{
          probe_id: 'probe_00000001', outcome: 'success', clean_session: true,
          surface: 'Library-Report', route: 'browser', environment_alias: 'env-a',
          build: '11.6.0700.01234', observed_at: '2026-07-24T09:00:00Z',
          result_ref: `scenarios/${thirdUnitId}/result.json`, object_name: 'RPT_Fixture_A',
        }],
      }))
      const fourth = runStage(runDir, 'execution', 'enforce')
      expect(fourth.status, fourth.stderr).toBe(0)
      const fourthManifestPath = fourth.stdout.match(/SPAWN_MANIFEST: (.+)/)?.[1]?.trim()
      expect(fourthManifestPath).toBeTruthy()
      const fourthManifest = JSON.parse(readFileSync(fourthManifestPath, 'utf8'))
      const fourthUnitId = fourthManifest.requests[0].scenario_id
        ?? fourthManifest.requests[0].dispatch.env.QA_BROWSER_UNIT_ID
      expect(fourthUnitId).toBe('campaign_00000002:canary:budget:Mobile-Report:view')

      const budgetCanaryDir = join(runDir, 'scenarios', fourthUnitId)
      mkdirSync(budgetCanaryDir, { recursive: true })
      writeFileSync(join(budgetCanaryDir, 'result.json'), JSON.stringify({
        scenario_id: fourthUnitId,
        status: 'pass',
        evidence: { observed: 'budget canary passed' },
      }))

      const completed = runStage(runDir, 'execution', 'enforce')
      expect(completed.status, completed.stderr).toBe(0)
      expect(completed.stdout).not.toMatch(/SPAWN_MANIFEST/)
      const completedTask = JSON.parse(readFileSync(taskPath, 'utf8'))
      expect(completedTask.stages.execution.status).toBe('completed')
      expect(existsSync(join(runDir, 'coverage_v3_metrics.json'))).toBe(true)
      const feedback = JSON.parse(readFileSync(join(runDir, 'knowledge_feedback_results.json'), 'utf8'))
      expect(feedback.records).toMatchObject([{ probe_id: 'probe_00000001', status: 'verified' }])
      const executionGates = readFileSync(join(runDir, 'trace.jsonl'), 'utf8').trim().split('\n').map(JSON.parse)
        .filter((row) => row.kind === 'gate' && row.stage === 'execution')
      expect(executionGates.map((row) => row.gate)).toEqual(expect.arrayContaining([
        'manual_gate_completion', 'run_accounting',
      ]))
      expect(executionGates.every((row) => row.verdict === 'pass')).toBe(true)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('inherits a pre-execution priority:P0 request across resumes and never expands into P1', { timeout: 245000 }, () => {
    const runDir = seedEnforceRunDir('CC-ENFORCE-P0-SCOPE')
    try {
      const p1 = { ...campaign(2), priority: 'P1' }
      writeFileSync(
        join(runDir, 'context', 'qa_execution_contract.json'),
        JSON.stringify(contractFixture([campaign(1), p1])),
      )
      expect(runStage(runDir, 'test_plan', 'enforce').status).toBe(0)
      expect(runStage(runDir, 'review', 'enforce').status).toBe(0)
      const manifestPath = join(runDir, 'coverage_execution_manifest.json')
      const frozenBytes = readFileSync(manifestPath, 'utf8')
      const taskPath = join(runDir, 'task.json')
      const accepted = runStage(runDir, 'user_plan_approval', 'enforce', { SCENARIO_FILTER: 'priority:P0' })
      expect(accepted.status, accepted.stderr).toBe(0)
      expect(accepted.stdout).toMatch(/SPAWN_MANIFEST/)
      const task = JSON.parse(readFileSync(taskPath, 'utf8'))
      expect(task.flags.scenario_filter).toBe('priority:P0')
      for (const stage of ['user_plan_approval', 'object_creation']) task.stages[stage].status = 'completed'
      writeFileSync(taskPath, JSON.stringify(task))

      const first = runStage(runDir, 'execution', 'enforce')
      expect(first.status, first.stderr).toBe(0)
      const dispatchPath = first.stdout.match(/SPAWN_MANIFEST: (.+)/)?.[1]?.trim()
      const dispatch = JSON.parse(readFileSync(dispatchPath, 'utf8'))
      expect(dispatch.requests.map((request) => request.scenario_id ?? request.dispatch.env.QA_BROWSER_UNIT_ID))
        .toEqual(['campaign_00000001:master'])

      const conflict = runStage(runDir, 'execution', 'enforce', { SCENARIO_FILTER: 'priority:P1' })
      expect(conflict.status).not.toBe(0)
      expect(conflict.stderr).toMatch(/conflicts with frozen execution scope/)

      const resultDir = join(runDir, 'scenarios', 'campaign_00000001:master')
      mkdirSync(resultDir, { recursive: true })
      writeFileSync(join(resultDir, 'result.json'), JSON.stringify({
        scenario_id: 'campaign_00000001:master', status: 'pass',
        evidence: { observed: 'P0 passed' },
      }))
      const completed = runStage(runDir, 'execution', 'enforce')
      expect(completed.status, completed.stderr).toBe(0)
      expect(completed.stdout).not.toMatch(/SPAWN_MANIFEST/)
      expect(readFileSync(manifestPath, 'utf8')).toBe(frozenBytes)

      const scope = JSON.parse(readFileSync(join(runDir, 'execution_scope.json'), 'utf8'))
      expect(scope).toMatchObject({ expression: 'priority:P0', selected_ids: ['campaign_00000001:master'] })
      const persistedTask = JSON.parse(readFileSync(taskPath, 'utf8'))
      expect(persistedTask.stages.execution.status).toBe('completed')
      expect(persistedTask.scenarios.find((scenario) => scenario.id === 'campaign_00000002:master'))
        .toMatchObject({ status: 'out_of_scope', testable: false })
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('dispatches from the frozen v3 manifest after the mutable planner sidecar is removed', { timeout: 85000 }, () => {
    const runDir = seedEnforceRunDir('CC-ENFORCE-FROZEN-SOURCE')
    try {
      expect(runStage(runDir, 'test_plan', 'enforce').status).toBe(0)
      rmSync(join(runDir, 'context', 'qa_execution_contract.json'))

      const taskPath = join(runDir, 'task.json')
      const task = JSON.parse(readFileSync(taskPath, 'utf8'))
      for (const stage of ['review', 'user_plan_approval', 'object_creation']) {
        task.stages[stage].status = 'completed'
      }
      writeFileSync(taskPath, JSON.stringify(task))

      const execution = runStage(runDir, 'execution', 'enforce')
      expect(execution.status, execution.stderr).toBe(0)
      const manifestPath = execution.stdout.match(/SPAWN_MANIFEST: (.+)/)?.[1]?.trim()
      expect(manifestPath).toBeTruthy()
      const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
      const unitId = manifest.requests[0].scenario_id
        ?? manifest.requests[0].dispatch.env.QA_BROWSER_UNIT_ID
      expect(unitId).toBe('campaign_00000001:master')

      const persistedTask = JSON.parse(readFileSync(taskPath, 'utf8'))
      expect(persistedTask.stages.execution.status).toBe('in_progress')
      expect(persistedTask.scenarios[0].status).toBe('pending')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('never executes a frozen v3 run after rollout is switched to off', { timeout: 85000 }, () => {
    const runDir = seedEnforceRunDir('CC-ENFORCE-ROLLBACK')
    try {
      expect(runStage(runDir, 'test_plan', 'enforce').status).toBe(0)
      const taskPath = join(runDir, 'task.json')
      const task = JSON.parse(readFileSync(taskPath, 'utf8'))
      for (const stage of ['review', 'user_plan_approval', 'object_creation']) {
        task.stages[stage].status = 'completed'
      }
      writeFileSync(taskPath, JSON.stringify(task))

      const execution = runStage(runDir, 'execution', 'off')
      expect(execution.status).not.toBe(0)
      expect(execution.stdout).not.toMatch(/SPAWN_MANIFEST/)
      expect(execution.stderr).toMatch(/rollout mode.*off|fresh run/i)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('fails instead of redispatching a v3 unit after three real spawn attempts', { timeout: 85000 }, () => {
    const runDir = seedEnforceRunDir('CC-ENFORCE-RETRY-CAP')
    try {
      expect(runStage(runDir, 'test_plan', 'enforce').status).toBe(0)
      const taskPath = join(runDir, 'task.json')
      const task = JSON.parse(readFileSync(taskPath, 'utf8'))
      for (const stage of ['review', 'user_plan_approval', 'object_creation']) {
        task.stages[stage].status = 'completed'
      }
      writeFileSync(taskPath, JSON.stringify(task))
      writeFileSync(join(runDir, 'events.jsonl'), [1, 2, 3].map((attempt) => JSON.stringify({
        kind: 'scenario_start',
        stage: 'execution',
        attempt,
        id: 'campaign_00000001:master',
        scenario_id: 'campaign_00000001:master',
        timestamp: `2026-07-24T09:00:0${attempt}Z`,
      })).join('\n') + '\n')

      const execution = runStage(runDir, 'execution', 'enforce')
      expect(execution.status).not.toBe(0)
      expect(execution.stdout).not.toMatch(/SPAWN_MANIFEST/)
      expect(execution.stderr).toMatch(/campaign_00000001:master.*3 spawn attempts|retry cap/i)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('refuses a blocked v3 result that omits its typed failure kind', { timeout: 85000 }, () => {
    const runDir = seedEnforceRunDir('CC-ENFORCE-BLOCK-KIND')
    try {
      expect(runStage(runDir, 'test_plan', 'enforce').status).toBe(0)
      const taskPath = join(runDir, 'task.json')
      const task = JSON.parse(readFileSync(taskPath, 'utf8'))
      for (const stage of ['review', 'user_plan_approval', 'object_creation']) {
        task.stages[stage].status = 'completed'
      }
      writeFileSync(taskPath, JSON.stringify(task))
      const resultDir = join(runDir, 'scenarios', 'campaign_00000001:master')
      mkdirSync(resultDir, { recursive: true })
      writeFileSync(join(resultDir, 'result.json'), JSON.stringify({
        scenario_id: 'campaign_00000001:master',
        status: 'blocked',
        evidence: { observed: 'login page remained visible' },
        errors: [{ component: 'auth', code: 'TRANSIENT_ERROR', detail: 'login unavailable' }],
      }))

      const execution = runStage(runDir, 'execution', 'enforce')
      expect(execution.status).not.toBe(0)
      expect(execution.stderr).toMatch(/blocked.*failure_kind|failure_kind.*required/i)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('refuses a failed v3 result that omits its typed failure kind', { timeout: 85000 }, () => {
    const runDir = seedEnforceRunDir('CC-ENFORCE-FAIL-KIND')
    try {
      expect(runStage(runDir, 'test_plan', 'enforce').status).toBe(0)
      const taskPath = join(runDir, 'task.json')
      const task = JSON.parse(readFileSync(taskPath, 'utf8'))
      for (const stage of ['review', 'user_plan_approval', 'object_creation']) {
        task.stages[stage].status = 'completed'
      }
      writeFileSync(taskPath, JSON.stringify(task))
      const resultDir = join(runDir, 'scenarios', 'campaign_00000001:master')
      mkdirSync(resultDir, { recursive: true })
      writeFileSync(join(resultDir, 'result.json'), JSON.stringify({
        scenario_id: 'campaign_00000001:master',
        status: 'fail',
        evidence: { observed: 'request timed out' },
      }))

      const execution = runStage(runDir, 'execution', 'enforce')
      expect(execution.status).not.toBe(0)
      expect(execution.stderr).toMatch(/fail.*failure_kind|failure_kind.*required/i)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('refuses an evidence-free terminal v3 result instead of manufacturing proof', { timeout: 85000 }, () => {
    const runDir = seedEnforceRunDir('CC-ENFORCE-EVIDENCE-REQUIRED')
    try {
      expect(runStage(runDir, 'test_plan', 'enforce').status).toBe(0)
      const taskPath = join(runDir, 'task.json')
      const task = JSON.parse(readFileSync(taskPath, 'utf8'))
      for (const stage of ['review', 'user_plan_approval', 'object_creation']) {
        task.stages[stage].status = 'completed'
      }
      writeFileSync(taskPath, JSON.stringify(task))
      const resultDir = join(runDir, 'scenarios', 'campaign_00000001:master')
      mkdirSync(resultDir, { recursive: true })
      writeFileSync(join(resultDir, 'result.json'), JSON.stringify({
        scenario_id: 'campaign_00000001:master',
        status: 'pass',
        observations: ['', null],
      }))

      const execution = runStage(runDir, 'execution', 'enforce')
      expect(execution.status).not.toBe(0)
      expect(execution.stderr).toMatch(/evidence.*required|terminal.*evidence/i)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('preserves explicit parallel results before propagating a fixture block', { timeout: 85000 }, () => {
    const runDir = seedEnforceRunDir('CC-ENFORCE-PARALLEL-RESULTS')
    try {
      writeFileSync(
        join(runDir, 'context', 'qa_execution_contract.json'),
        JSON.stringify(contractFixture([campaign(1), campaign(2)])),
      )
      expect(runStage(runDir, 'test_plan', 'enforce').status).toBe(0)
      const taskPath = join(runDir, 'task.json')
      const task = JSON.parse(readFileSync(taskPath, 'utf8'))
      for (const stage of ['review', 'user_plan_approval', 'object_creation']) {
        task.stages[stage].status = 'completed'
      }
      writeFileSync(taskPath, JSON.stringify(task))

      const blockedDir = join(runDir, 'scenarios', 'campaign_00000001:master')
      const passedDir = join(runDir, 'scenarios', 'campaign_00000002:master')
      mkdirSync(blockedDir, { recursive: true })
      mkdirSync(passedDir, { recursive: true })
      writeFileSync(join(blockedDir, 'result.json'), JSON.stringify({
        scenario_id: 'campaign_00000001:master',
        status: 'blocked',
        failure_kind: 'fixture',
        evidence: { observed: 'fixture setup failed' },
      }))
      writeFileSync(join(passedDir, 'result.json'), JSON.stringify({
        scenario_id: 'campaign_00000002:master',
        status: 'pass',
        evidence: { observed: 'checks passed before sibling block was ingested' },
      }))

      runStage(runDir, 'execution', 'enforce')
      const journal = JSON.parse(readFileSync(join(runDir, 'coverage_v3_unit_journal.json'), 'utf8'))
      const latestPassed = journal.events
        .filter((event) => event.unit_id === 'campaign_00000002:master')
        .at(-1)
      expect(latestPassed.status).toBe('pass')
      expect(latestPassed.evidence).toMatchObject({ observed: 'checks passed before sibling block was ingested' })
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('never co-batches runnable campaigns with incompatible fixture state', { timeout: 85000 }, () => {
    const runDir = seedEnforceRunDir('CC-ENFORCE-STATE-COMPATIBLE')
    try {
      const second = { ...campaign(2), fixture: 'RPT_Fixture_B' }
      writeFileSync(join(runDir, 'context', 'qa_execution_contract.json'), JSON.stringify(contractFixture([
        campaign(1), second,
      ])))
      expect(runStage(runDir, 'test_plan', 'enforce').status).toBe(0)
      const taskPath = join(runDir, 'task.json')
      const task = JSON.parse(readFileSync(taskPath, 'utf8'))
      for (const stage of ['review', 'user_plan_approval', 'object_creation']) task.stages[stage].status = 'completed'
      writeFileSync(taskPath, JSON.stringify(task))

      const execution = runStage(runDir, 'execution', 'enforce', { QA_BROWSER_LANES: '2' })
      expect(execution.status, execution.stderr).toBe(0)
      const manifestPath = execution.stdout.match(/SPAWN_MANIFEST: (.+)/)?.[1]?.trim()
      const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
      expect(manifest.requests).toHaveLength(1)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})
