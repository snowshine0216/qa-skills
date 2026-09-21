import { describe, it, expect } from 'vitest'
import { defaultTask, defaultRun, withStageStatus } from '../../lib/pipeline/runState.mjs'

const GENERIC_V2_STAGES = [
  'init', 'inputs', 'analyze', 'plan', 'bind', 'author',
  'local_run', 'pr', 'ci_job', 'ci_run', 'finalize',
]

describe('defaultTask', () => {
  it('includes stable plan_digest and plan_approval keys', () => {
    const task = defaultTask('FEAT-A', { env: 'u6btx', envUrl: 'https://example/' })
    expect(task.plan_digest).toBeNull()
    expect(task.plan_reuse_digest).toBeNull()
    expect(task.plan_approval).toBeNull()
    expect(task.plan_feedback_round).toBeNull()
    expect(task.pr_url).toBeNull()
    expect(task).not.toHaveProperty('password')
    expect(JSON.stringify(task)).not.toMatch(/password/i)
  })

  it('persists the minted run_id separately from the feature', () => {
    const task = defaultTask('FEAT-A', {}, { runId: '20260826T000000Z-abcd1234' })
    expect(task.run_id).toBe('20260826T000000Z-abcd1234')
    expect(task.feature).toBe('FEAT-A')
  })

  it('allocates eleven generic-v2 stage keys including analyze', () => {
    const task = defaultTask('FEAT-A', {}, { runId: 'run-1', profile: 'generic-v2' })
    expect(Object.keys(task.stages)).toEqual(GENERIC_V2_STAGES)
    expect(task.stages.analyze.status).toBe('pending')
  })

  it('copies users and role_env names from parsed args', () => {
    const task = defaultTask('FEAT-A', {
      users: [{ role: 'author', username: 'alice' }],
      passwordEnv: { author: 'AUTHOR_PASSWORD' },
    }, { runId: 'run-1' })
    expect(task.users).toEqual([{ role: 'author', username: 'alice' }])
    expect(task.role_env).toEqual({ author: 'AUTHOR_PASSWORD' })
    expect(task).not.toHaveProperty('password')
    expect(task).not.toHaveProperty('password_env')
  })
})

describe('defaultRun', () => {
  it('stores the minted run_id, feature, contract schema, and generic-v2 profile', () => {
    const run = defaultRun('FEAT-A', { runId: '20260826T000000Z-abcd1234' })
    expect(run.run_id).toBe('20260826T000000Z-abcd1234')
    expect(run.feature).toBe('FEAT-A')
    expect(run.contract_schema_version).toBe('wdio-author-contract/v3')
    expect(run.workflow.profile).toBe('generic-v2')
  })
})


describe('withStageStatus', () => {
  it('marks overall blocked when a stage halts', () => {
    const halted = withStageStatus(defaultTask('BCED-5250'), 'plan', 'halted', '2026-08-24T00:00:00.000Z')
    expect(halted.stages.plan.status).toBe('halted')
    expect(halted.overall_status).toBe('blocked')
    expect(halted.status).toBe('blocked')
  })

  it('unblocks overall_status when the only halted stage completes', () => {
    const started = withStageStatus(defaultTask('BCED-5250'), 'init', 'completed', 't1')
    const inputs = withStageStatus(started, 'inputs', 'completed', 't2')
    const bind = withStageStatus(inputs, 'bind', 'completed', 't3')
    const halted = withStageStatus(bind, 'plan', 'halted', 't4')
    expect(halted.overall_status).toBe('blocked')
    const completed = withStageStatus(halted, 'plan', 'completed', 't5')
    expect(completed.stages.plan.status).toBe('completed')
    expect(completed.overall_status).toBe('in_progress')
    expect(completed.status).toBe('in_progress')
    expect(completed.stages.author.status).toBe('pending')
  })

  it('stays blocked when another stage is still halted', () => {
    const inputsHalted = withStageStatus(defaultTask('BCED-5250'), 'inputs', 'halted', 't1')
    const planHalted = withStageStatus(inputsHalted, 'plan', 'halted', 't2')
    const planDone = withStageStatus(planHalted, 'plan', 'completed', 't3')
    expect(planDone.stages.plan.status).toBe('completed')
    expect(planDone.stages.inputs.status).toBe('halted')
    expect(planDone.overall_status).toBe('blocked')
  })

  it('marks overall failed when a stage fails', () => {
    const failed = withStageStatus(defaultTask('BCED-5250'), 'local_run', 'failed', '2026-08-24T00:00:00.000Z')
    expect(failed.stages.local_run.status).toBe('failed')
    expect(failed.stages.local_run.completed_at).toBe('2026-08-24T00:00:00.000Z')
    expect(failed.overall_status).toBe('failed')
    expect(failed.status).toBe('failed')
    expect(failed.stages.pr.status).toBe('pending')
  })

  it('stores error on fail and reason on halt without leaking password keys', () => {
    const task = defaultTask('FEAT-SYN', {
      passwordEnv: { author: 'AUTHOR_SECRET' },
    }, { runId: 'run-1' })
    const failed = withStageStatus(task, 'local_run', 'failed', 't-fail', {
      error: 'wdio exited 1',
      password: 'hunter2',
    })
    expect(failed.stages.local_run.error).toBe('wdio exited 1')
    expect(failed.stages.local_run).not.toHaveProperty('password')
    expect(JSON.stringify(failed.stages.local_run)).not.toMatch(/hunter2/)

    const halted = withStageStatus(failed, 'plan', 'halted', 't-halt', {
      reason: 'HALT_REASON: plan-unconfirmed',
      password: 'hunter2',
    })
    expect(halted.stages.plan.reason).toBe('HALT_REASON: plan-unconfirmed')
    expect(halted.stages.plan).not.toHaveProperty('password')
    expect(halted.stages.local_run.error).toBe('wdio exited 1')
    expect(JSON.stringify(halted.stages.plan)).not.toMatch(/hunter2/)
  })

  it('keeps halted as blocked when a later stage also failed', () => {
    const halted = withStageStatus(defaultTask('BCED-5250'), 'plan', 'halted', 't1')
    const failed = withStageStatus(halted, 'local_run', 'failed', 't2')
    expect(failed.stages.plan.status).toBe('halted')
    expect(failed.stages.local_run.status).toBe('failed')
    expect(failed.overall_status).toBe('blocked')
    expect(failed.status).toBe('blocked')
  })
})
