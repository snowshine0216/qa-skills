import { expect, it, vi } from 'vitest'
import { appendFileSync, existsSync, readFileSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { executionFixture, json, pausedBrowser, successfulBrowser } from './executionAuthenticationFixtures.mjs'
import { authenticationAdmissionCases } from './executionAuthenticationAdmissionCases.mjs'

export function authenticationCases({ route, browser, invoke, retain }) {
  const setup = () => {
    const fixture = executionFixture(route)
    retain(fixture)
    for (const [key, value] of Object.entries(fixture.env)) vi.stubEnv(key, value)
    browser.mockReset().mockImplementation(successfulBrowser)
    return fixture
  }
  const noPublication = (fixture) => {
    expect(existsSync(join(fixture.runDir, 'spawn_manifest_exec_batch.json'))).toBe(false)
    expect(existsSync(join(fixture.runDir, 'dispatch', 'stage_pool_requests.json'))).toBe(false)
    const events = readFileSync(join(fixture.runDir, 'events.jsonl'), 'utf8')
    expect(events).not.toMatch(/"kind":"scenario_start"/)
  }

  it('does not repeat browser login when replaying the validated route with its receipt', async () => {
    const fixture = setup()
    expect((await invoke(fixture).catch((error) => error)).message).toBe('spawn')
    expect(browser.mock.calls.filter(([args]) => args.includes('fill') && args.includes('--submit'))).toHaveLength(5)
    expect(readFileSync(join(fixture.runDir, 'lane_auth.json'), 'utf8')).not.toContain('synthetic-only')
  })

  mutationCases({ setup, invoke, browser, noPublication })
  authenticationAdmissionCases({ setup, invoke, browser, noPublication, route })

  it('rejects failed authentication without manifest or booked attempt', async () => {
    const fixture = setup()
    browser.mockImplementation(async () => ({ code: 1, stdout: '', stderr: 'synthetic-only' }))
    expect((await invoke(fixture).catch((error) => error)).message).toMatch(/SETUP_BLOCKED/)
    noPublication(fixture)
    expect(readFileSync(join(fixture.runDir, 'lane_auth_inflight.json'), 'utf8')).toContain('failed')
  })

  it('rejects a fresh authentication claim before manifest publication', async () => {
    const fixture = setup()
    let captures = 0
    const captureLifecycle = async () => {
      if (++captures === 2) json(join(fixture.runDir, 'lane_auth_inflight.json'),
        { schema_version: 1, state: 'inflight' })
      return { external_intents: [] }
    }
    const outcome = await invoke(fixture, { captureLifecycle }).catch((error) => error)
    expect(outcome.code).toBe('LANE_AUTHENTICATION_IN_PROGRESS')
    noPublication(fixture)
  })
}

function mutationCases({ setup, invoke, browser, noPublication }) {
  for (const mutation of ['generation', 'account', 'fixture', 'recovery', 'state', 'policy', 'runtime-policy']) {
    it(`fails closed when ${mutation} changes during browser authentication`, async () => {
      const fixture = setup()
      if (mutation === 'runtime-policy') {
        const { library_execution_policy, ...legacy } = fixture.env
        json(join(fixture.runDir, 'context', 'environment.json'), legacy)
      }
      const pause = pausedBrowser(browser)
      const attempt = invoke(fixture).catch((error) => error)
      try {
        await Promise.race([pause.entered, attempt.then((error) => { throw error })])
        applyMutation(fixture, mutation)
      } finally { pause.release() }
      const outcome = await attempt
      if (mutation !== 'generation') expect(outcome).toBeInstanceOf(Error)
      expect(outcome.message).not.toBe('spawn')
      expect(browser.mock.calls.filter(([args]) => args.includes('fill') && args.includes('--submit')).length).toBeLessThanOrEqual(5)
      if (mutation !== 'generation') noPublication(fixture)
      else expect(existsSync(join(fixture.runDir, 'spawn_manifest_exec_batch.json'))).toBe(false)
    })
  }
}

function applyMutation(fixture, mutation) {
  if (mutation === 'generation') {
    const id = fixture.state.task.scenarios[0].id
    for (const kind of ['scenario_start', 'scenario_end']) appendFileSync(join(fixture.runDir, 'events.jsonl'),
      JSON.stringify({ kind, id, scenario_id: id, attempt: 1, stage: 'execution' }) + '\n')
  }
  if (mutation === 'account') json(join(fixture.runDir, 'context', 'environment.json'),
    { ...fixture.env, QA_LANE_5_USER: 'unapproved-user' })
  if (mutation === 'fixture') json(join(fixture.runDir, 'objects_to_create.json'),
    { strategy_objects: [{ id: 's', name: 'Private subscription', object_type: 'subscription' }] })
  if (mutation === 'recovery') json(join(fixture.runDir, 'sync_plan_recovery.json'), {})
  if (mutation === 'state') unlinkSync(fixture.state.taskPath)
  if (mutation === 'policy') {
    const { library_execution_policy, ...legacy } = fixture.env
    json(join(fixture.runDir, 'context', 'environment.json'), legacy)
    vi.stubEnv('library_execution_policy', '')
  }
  if (mutation === 'runtime-policy') vi.stubEnv('library_execution_policy', '')
}
