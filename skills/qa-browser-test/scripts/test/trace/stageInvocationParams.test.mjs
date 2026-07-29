// PURE: the resolved parameters a qa-browser-test stage was invoked with.
//
// This skill's task.json carries an `envs` tree of URLs and user slots, so the
// redaction assertions below are the load-bearing ones. trace.jsonl is
// append-only: a credential written into it once cannot be unwritten.
import { describe, it, expect } from 'vitest'
import { stageInvocationParams, TRACED_ENV_FLAGS } from '../../lib/trace/stageInvocationParams.mjs'

const RUN_DIR = '/tmp/qbt-invocation-run'
const call = (overrides = {}) => stageInvocationParams({
  stage: 'execution', runDir: RUN_DIR, task: {}, env: {}, ...overrides,
})

describe('stageInvocationParams — the entry point and coordinates', () => {
  it('names the dispatcher and the stage it dispatched', () => {
    expect(call({ stage: 'final_report' }).entry).toBe('stageDispatch.mjs final_report')
  })

  it('always carries the stage and run dir', () => {
    expect(call().params).toMatchObject({ stage: 'execution', run_dir: RUN_DIR })
  })
})

describe('stageInvocationParams — the parameters that change what a stage does', () => {
  it('carries the plan path, status and iteration counters', () => {
    const task = {
      run_id: 'BCIN-8194',
      qa_plan_path: '/plans/qa_plan.md',
      status: 'in_progress',
      review_iteration: 2,
    }
    expect(call({ task }).params).toMatchObject({
      run_id: 'BCIN-8194',
      qa_plan_path: '/plans/qa_plan.md',
      status: 'in_progress',
      review_iteration: 2,
    })
  })

  it('carries the run flags', () => {
    const task = { flags: { headless: false, skip_confirm: true } }
    expect(call({ task }).params.flags).toEqual({ headless: false, skip_confirm: true })
  })

  it('carries the stage’s own status, which is what distinguishes a resume', () => {
    const task = { stages: { execution: { status: 'in_progress' } } }
    expect(call({ task }).params.stage_status).toBe('in_progress')
  })

  // A plan that produced no scenarios is a real and important state, and a
  // different one from a task whose scenario list has not been built yet.
  it('records a scenario count of 0, and omits the field when there is no list at all', () => {
    expect(call({ task: { scenarios: [] } }).params.scenario_count).toBe(0)
    expect(call({ task: {} }).params).not.toHaveProperty('scenario_count')
  })
})

describe('stageInvocationParams — redaction', () => {
  it('carries only the environment NAMES, never their urls or user slots', () => {
    const task = {
      envs: {
        library: {
          urls: { default: 'https://env-123.customer.cloud.microstrategy.com' },
          users: { default: { user: 'qa-admin', pass_env: 'QA_LIBRARY_DEFAULT_PASS' } },
        },
        webstation: { urls: { default: 'https://ws.example.com' }, users: {} },
      },
    }
    const params = call({ task }).params
    expect(params.environments).toEqual(['library', 'webstation'])

    const serialized = JSON.stringify(params)
    expect(serialized).not.toContain('microstrategy.com')
    expect(serialized).not.toContain('qa-admin')
    expect(serialized).not.toContain('QA_LIBRARY_DEFAULT_PASS')
  })

  it('carries the behaviour flags from the env', () => {
    const env = { QA_BROWSER_LANES: '3', QA_BROWSER_HEADLESS: '1' }
    expect(call({ env }).params.env).toEqual({ QA_BROWSER_LANES: '3', QA_BROWSER_HEADLESS: '1' })
  })

  it('drops credentials, identities and the serialized env tree', () => {
    const env = {
      QA_BROWSER_TEST_PASS: 'hunter2',
      QA_BROWSER_PW_SESSION: 'session-cookie-value',
      QA_BROWSER_TEST_USER: 'qa-admin',
      QA_BROWSER_ENVS_JSON: '{"library":{"urls":{"default":"https://secret.example.com"}}}',
      QA_BROWSER_LANES: '3',
    }
    const serialized = JSON.stringify(call({ env }).params)
    for (const secret of ['hunter2', 'session-cookie-value', 'qa-admin', 'secret.example.com']) {
      expect(serialized, secret).not.toContain(secret)
    }
    expect(call({ env }).params.env).toEqual({ QA_BROWSER_LANES: '3' })
  })

  it('keeps every credential-bearing variable off the allowlist by name', () => {
    for (const name of ['QA_BROWSER_TEST_PASS', 'QA_BROWSER_PW_SESSION', 'QA_BROWSER_TEST_USER', 'QA_BROWSER_ENVS_JSON']) {
      expect(TRACED_ENV_FLAGS, name).not.toContain(name)
    }
  })
})

describe('stageInvocationParams — purity', () => {
  it('is deterministic: same input, byte-identical output', () => {
    const task = { run_id: 'BCIN-8194', flags: { headless: true } }
    expect(JSON.stringify(call({ task }))).toBe(JSON.stringify(call({ task })))
  })

  it('does not mutate the task or env it is given', () => {
    const task = { run_id: 'BCIN-8194', flags: { headless: true } }
    const env = { QA_BROWSER_LANES: '3' }
    const before = JSON.stringify({ task, env })
    call({ task, env })
    expect(JSON.stringify({ task, env })).toBe(before)
  })

  it('never throws on a missing task or env', () => {
    expect(() => stageInvocationParams({ stage: 'init', runDir: RUN_DIR })).not.toThrow()
    expect(stageInvocationParams({ stage: 'init', runDir: RUN_DIR }).params.stage).toBe('init')
  })
})
