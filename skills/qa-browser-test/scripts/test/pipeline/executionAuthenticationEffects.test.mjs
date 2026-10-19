import { afterEach, expect, it, vi } from 'vitest'
import { rmSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { runExecution } from '../../lib/pipeline/executionStage.mjs'
import { withDispatchAdvanceLock } from '../../lib/dispatch-control/dispatchAdvanceLock.mjs'
import { withCommitLock } from '../../lib/unit-commit/commitLock.mjs'
import { executionFixture, pausedBrowser, successfulBrowser } from '../dispatch-control/executionAuthenticationFixtures.mjs'
import { authenticationCases } from '../dispatch-control/executionAuthenticationCases.mjs'

const browser = vi.hoisted(() => vi.fn())
vi.mock('../../lib/browser-session/playwrightCliRunner.mjs', () => ({ runPlaywrightCli: browser }))
let fixture
afterEach(() => { if (fixture) rmSync(fixture.runDir, { recursive: true, force: true }); vi.unstubAllEnvs() })
authenticationCases({ route: 'classic', browser, retain: (value) => { fixture = value },
  invoke: (value, opts = {}) => runExecution(value.state,
    { runDir: value.runDir, sessionOwnerDir: value.runDir, ...opts }) })

it('classic production route releases dispatch and commit locks during required-pool browser authentication', async () => {
  fixture = executionFixture('classic')
  for (const [key, value] of Object.entries(fixture.env)) vi.stubEnv(key, value)
  browser.mockReset().mockImplementation(successfulBrowser)
  const pause = pausedBrowser(browser)
  const attempt = runExecution(fixture.state, { runDir: fixture.runDir,
    sessionOwnerDir: fixture.runDir }).catch((error) => error)
  try {
    await Promise.race([pause.entered, attempt.then((error) => { throw error })])
    await expect(withDispatchAdvanceLock(fixture.runDir, () => withCommitLock(fixture.runDir,
      () => true, { timeoutMs: 100 }), { timeoutMs: 100 })).resolves.toBe(true)
    expect(existsSync(join(fixture.runDir, 'spawn_manifest_exec_batch.json'))).toBe(false)
  } finally { pause.release(); await attempt }
  expect((await attempt).message).toBe('spawn')
})
