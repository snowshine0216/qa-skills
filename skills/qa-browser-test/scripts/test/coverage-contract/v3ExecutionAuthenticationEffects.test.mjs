import { afterEach, expect, it, vi } from 'vitest'
import { rmSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { runV3Execution } from '../../lib/coverage-contract/v3ExecutionDispatch.mjs'
import { runExecution } from '../../lib/pipeline/executionStage.mjs'
import { withDispatchAdvanceLock } from '../../lib/dispatch-control/dispatchAdvanceLock.mjs'
import { withCommitLock } from '../../lib/unit-commit/commitLock.mjs'
import { executionFixture, pausedBrowser, successfulBrowser } from '../dispatch-control/executionAuthenticationFixtures.mjs'
import { authenticationCases } from '../dispatch-control/executionAuthenticationCases.mjs'

const browser = vi.hoisted(() => vi.fn())
vi.mock('../../lib/browser-session/playwrightCliRunner.mjs', () => ({ runPlaywrightCli: browser }))
let fixture
afterEach(() => { if (fixture) rmSync(fixture.runDir, { recursive: true, force: true }); vi.unstubAllEnvs() })
authenticationCases({ route: 'v3', browser, retain: (value) => { fixture = value },
  invoke: (value, opts = {}) => runV3Execution(value.state,
    { runDir: value.runDir, sessionOwnerDir: value.runDir, ...opts }, value.manifest) })

it.each(['direct', 'classic-parent'])('v3 %s route releases dispatch and commit locks during required-pool browser authentication', async (route) => {
  fixture = executionFixture('v3')
  for (const [key, value] of Object.entries(fixture.env)) vi.stubEnv(key, value)
  browser.mockReset().mockImplementation(successfulBrowser)
  const pause = pausedBrowser(browser)
  vi.stubEnv('QA_BROWSER_COVERAGE_CONTRACT', '3')
  const opts = { runDir: fixture.runDir, sessionOwnerDir: fixture.runDir }
  const attempt = (route === 'direct' ? runV3Execution(fixture.state, opts, fixture.manifest)
    : runExecution(fixture.state, opts)).catch((error) => error)
  try {
    await Promise.race([pause.entered, attempt.then((error) => { throw error })])
    await expect(withDispatchAdvanceLock(fixture.runDir, () => withCommitLock(fixture.runDir,
      () => true, { timeoutMs: 100 }), { timeoutMs: 100 })).resolves.toBe(true)
    expect(existsSync(join(fixture.runDir, 'spawn_manifest_exec_batch.json'))).toBe(false)
  } finally { pause.release(); await attempt }
  expect((await attempt).message).toBe('spawn')
})
