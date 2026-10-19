import { expect, it } from 'vitest'
import { appendFileSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { json, pausedBrowser, successfulBrowser } from './executionAuthenticationFixtures.mjs'

export function authenticationAdmissionCases({ setup, invoke, browser, noPublication, route }) {
  unchangedSelectionCase({ setup, invoke, browser })
  it('does not authenticate when no work is runnable', async () => {
    const fixture = setup()
    fixture.state.task.scenarios[0].status = 'pass'
    json(fixture.state.taskPath, fixture.state.task)
    if (route === 'v3') json(join(fixture.runDir, 'coverage_v3_unit_journal.json'), {
      events: [{ unit_id: fixture.state.task.scenarios[0].id, status: 'pass', attempt: 1,
        reason: null, evidence: null, ts: '2026-10-19T00:00:00Z' }], paused: false,
    })
    const outcome = await invoke(fixture).catch((error) => error)
    expect(outcome.message).not.toBe('spawn')
    expect(browser).not.toHaveBeenCalled()
    noPublication(fixture)
  })

  it('retains explicit filters before any browser effect', async () => {
    const fixture = setup()
    expect((await invoke(fixture, { scenarioFilter: 'foreign-unit' }).catch((error) => error)).message)
      .toMatch(/unknown scenario id/)
    expect(browser).not.toHaveBeenCalled()
  })

  it('rejects an incomplete five-account authentication pool', async () => {
    const fixture = setup()
    browser.mockImplementation(async (args) => args.some((arg) => arg.endsWith('-w5'))
      ? { code: 1, stdout: '', stderr: '' } : successfulBrowser(args))
    expect((await invoke(fixture).catch((error) => error)).message).toMatch(/SETUP_BLOCKED/)
    noPublication(fixture)
  })

  it('rejects a replaced authentication receipt before publication', async () => {
    const fixture = setup()
    let captures = 0
    const captureLifecycle = async () => {
      if (++captures === 2) {
        const path = join(fixture.runDir, 'lane_auth.json')
        json(path, { ...JSON.parse(readFileSync(path, 'utf8')), checked_at: -1 })
      }
      return { external_intents: [] }
    }
    const outcome = await invoke(fixture, { captureLifecycle }).catch((error) => error)
    expect(outcome.code).toBe('EXECUTION_AUTHENTICATION_STALE')
    noPublication(fixture)
  })
}

function unchangedSelectionCase({ setup, invoke, browser }) {
  it('accepts an unchanged selection despite unrelated lifecycle observations during authentication', async () => {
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
    expect(browser.mock.calls.filter(([args]) => args.includes('fill') && args.includes('--submit'))).toHaveLength(5)
  })
}
