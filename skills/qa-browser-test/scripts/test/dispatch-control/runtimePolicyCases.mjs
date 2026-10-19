import { expect, it, vi } from 'vitest'
import { appendFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { json, pausedBrowser, successfulBrowser } from './executionAuthenticationFixtures.mjs'
import { runtimePolicyFixture, read, submits, assertTransientRuntime } from './runtimePolicyFixtures.mjs'

export function runtimePolicyCases({ route, browser, retain, invoke }) {
  const setup = (source = 'runtime') => {
    const fixture = runtimePolicyFixture(source, route)
    retain(fixture)
    browser.mockReset().mockImplementation(successfulBrowser)
    return fixture
  }
  const noPublication = (fixture) => {
    expect(existsSync(join(fixture.runDir, 'spawn_manifest_exec_batch.json'))).toBe(false)
    expect(existsSync(join(fixture.runDir, 'dispatch/stage_pool_requests.json'))).toBe(false)
  }
  credentialPolicyCases({ setup, invoke, browser, noPublication })
  receiptPolicyCases({ setup, invoke, browser, noPublication })
}

function credentialPolicyCases({ setup, invoke, browser, noPublication }) {
  it.each([['QA_LANE_5_PASS', ''], ['QA_LANE_3_USER', 'inventory-substitute']])(
    'runtime policy fails closed on invalid %s without browser effects', async (key, value) => {
      const fixture = setup()
      vi.stubEnv(key, value)
      expect((await invoke(fixture).catch((error) => error)).message).toMatch(/SETUP_BLOCKED/)
      expect(browser).not.toHaveBeenCalled()
      noPublication(fixture)
    })
  it('persisted required policy survives a runtime legacy policy override', async () => {
    const fixture = setup('persisted')
    vi.stubEnv('QA_LIBRARY_EXECUTION_POLICY', 'legacy')
    vi.stubEnv('library_execution_policy', 'legacy')
    expect((await invoke(fixture).catch((error) => error)).message).toBe('spawn')
    expect(submits(browser)).toHaveLength(5)
    assertTransientRuntime(fixture)
  })
  it('persisted required policy rejects a runtime serial override', async () => {
    const fixture = setup('persisted')
    vi.stubEnv('QA_LIBRARY_EXECUTION_POLICY', 'legacy')
    vi.stubEnv('QA_BROWSER_PARALLEL', 'false')
    expect((await invoke(fixture).catch((error) => error)).message).toMatch(/SETUP_BLOCKED/)
    expect(browser).not.toHaveBeenCalled()
    noPublication(fixture)
  })
}

function receiptPolicyCases({ setup, invoke, browser, noPublication }) {
  it.each(['runtime', 'persisted'])('%s policy is revalidated across authentication receipt replay', async (source) => {
    const fixture = setup(source)
    const pause = pausedBrowser(browser)
    const attempt = invoke(fixture).catch((error) => error)
    try {
      await Promise.race([pause.entered, attempt.then((error) => { throw error })])
      vi.stubEnv('QA_LIBRARY_EXECUTION_POLICY', 'legacy')
    } finally { pause.release() }
    if (source === 'runtime') {
      expect((await attempt).code).toBe('EXECUTION_AUTHENTICATION_STALE')
      noPublication(fixture)
    } else {
      expect((await attempt).message).toBe('spawn')
      expect(submits(browser)).toHaveLength(5)
      assertTransientRuntime(fixture)
    }
  })
  it('runtime required publication rejects a replaced authentication receipt', async () => {
    const fixture = setup()
    let captures = 0
    const captureLifecycle = async () => {
      if (++captures === 2) json(join(fixture.runDir, 'lane_auth.json'),
        { ...read(fixture.runDir, 'lane_auth.json'), checked_at: -1 })
      return { external_intents: [] }
    }
    expect((await invoke(fixture, { captureLifecycle }).catch((error) => error)).code)
      .toBe('EXECUTION_AUTHENTICATION_STALE')
    noPublication(fixture)
  })
  observationPolicyCase({ setup, invoke, browser })
}

function observationPolicyCase({ setup, invoke, browser }) {
  it('runtime required receipt tolerates unrelated lifecycle observations without repeated login', async () => {
    const fixture = setup()
    const pause = pausedBrowser(browser)
    const attempt = invoke(fixture).catch((error) => error)
    try {
      await Promise.race([pause.entered, attempt.then((error) => { throw error })])
      appendFileSync(join(fixture.runDir, 'events.jsonl'), JSON.stringify({
        kind: 'scheduler_wait', reason: 'awaiting_inflight', stage: 'execution',
      }) + '\n')
    } finally { pause.release() }
    expect((await attempt).message).toBe('spawn')
    expect(submits(browser)).toHaveLength(5)
    assertTransientRuntime(fixture)
  })
}
