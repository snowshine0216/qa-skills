import { afterEach, expect, it } from 'vitest'
import { mkdtemp, mkdir, readFile, rm, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fork } from 'node:child_process'
import { once } from 'node:events'
import { withDispatchAdvanceLock } from '../../lib/dispatch-control/dispatchAdvanceLock.mjs'
import { ensureLanesAuthed } from '../../lib/browser-session/ensureLanesAuthed.mjs'
import { appendScenarioStartEvent, readEvents } from '../../lib/unit-commit/eventsLogger.mjs'
import { deriveLaneSessionName } from '../../lib/browser-session/sessionName.mjs'
import { performDispatchEffect } from '../../lib/batch/dispatchBatch.mjs'
import { prepareDispatchManifest } from '../../lib/scenario-execution/executionDispatchManifest.mjs'
import { prepareV3InventoryLaneDispatch } from '../../lib/coverage-contract/v3InventoryLaneDispatch.mjs'

const roots = []
const appUrl = 'https://synthetic.invalid/MicroStrategyLibrary'
const envInfo = {
  library_execution_policy: 'required-five-ai-admin-v1', QA_APP_URL: appUrl,
  ...Object.fromEntries([1, 2, 3, 4, 5].flatMap((n) => [
    [`QA_LANE_${n}_USER`, `ai-admin-${n}`], [`QA_LANE_${n}_PASS`, 'synthetic-password'],
  ])),
}
const deferred = () => {
  let resolve
  const promise = new Promise((done) => { resolve = done })
  return { promise, resolve }
}
const temporaryRun = async () => {
  const runDir = await mkdtemp(join(tmpdir(), 'ac-'))
  roots.push(runDir)
  return runDir
}
afterEach(async () => { await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))) })

function browserBoundary() {
  const sessions = new Set()
  const calls = []
  const runCli = async (args) => {
    calls.push(args)
    const session = args.find((arg) => arg.startsWith('-s='))?.slice(3)
    if (args.includes('close')) sessions.delete(session)
    if (args.includes('open')) sessions.add(session)
    const stdout = args[0] === 'list'
      ? '### Browsers\n' + [...sessions].map((name) => `- ${name}:\n  - status: open`).join('\n')
      : args.includes('eval') ? args.at(-1).includes('querySelector') ? 'true' : JSON.stringify(appUrl + '/#/home') : ''
    return { code: 0, stdout, stderr: '' }
  }
  return { calls, runCli }
}

function dispatchAuthentication(route, runDir, runCli) {
  const authenticate = (input) => ensureLanesAuthed({ ...input, runCli })
  if (route === 'batch') return performDispatchEffect({ ensureAuth: authenticate }, {
    record: { lane_mode: 'parallel' }, runDir, laneCount: 5, envConfig: envInfo,
    pendingLaneSessions: [], unitIds: [],
  })
  if (route === 'classic') return prepareDispatchManifest({
    runDir, envInfo, laneCount: 5, selected: [{ id: 'one' }], authenticate, runtimeConfig: {},
  })
  return prepareV3InventoryLaneDispatch({ runDir, envInfo, requestedLanes: 5,
    selectedUnits: [{ id: 'one' }], authenticate, runtimeConfig: {} })
}

it('rejects overlapping authentication before the second caller reaches any browser effect', async () => {
  const runDir = await temporaryRun()
  const browser = browserBoundary()
  const entered = deferred()
  const resume = deferred()
  const first = ensureLanesAuthed({ runDir, envInfo, lanes: 5, runCli: async (args) => {
    entered.resolve(); await resume.promise; return browser.runCli(args)
  } })
  await Promise.race([entered.promise, first])
  const secondCalls = []
  try {
    const second = ensureLanesAuthed({ runDir, envInfo, lanes: 5, runCli: async (args) => {
      secondCalls.push(args); return browser.runCli(args)
    } })
    await expect(second).rejects.toThrow(/LOCK_TIMEOUT|AUTHENTICATION_IN_PROGRESS/)
    expect(secondCalls).toEqual([])
  } finally { resume.resolve(); await first }
})

it('fences admission when another auth starts after authentication completed but before booking', async () => {
  const runDir = await temporaryRun()
  const browser = browserBoundary()
  await ensureLanesAuthed({ runDir, envInfo, lanes: 5, runCli: browser.runCli })
  const entered = deferred()
  const resume = deferred()
  const pending = ensureLanesAuthed({ runDir, envInfo, lanes: 5, runCli: async (args) => {
    entered.resolve(); await resume.promise; return browser.runCli(args)
  } })
  await Promise.race([entered.promise, pending])
  const start = () => appendScenarioStartEvent(runDir, { stage: 'execution', scenario_id: 'active', attempt: 1 })
  try {
    await expect(withDispatchAdvanceLock(runDir, async () => 'available')).resolves.toBe('available')
    await expect(start()).rejects.toThrow(/AUTHENTICATION_IN_PROGRESS/)
    expect(await readEvents(runDir)).toEqual([])
  } finally { resume.resolve(); await pending }
  await mkdir(join(runDir, 'dispatch'))
  await writeFile(join(runDir, 'dispatch/stage_pool_requests.json'), JSON.stringify([
    { unit_id: 'active', generation: 1, session: deriveLaneSessionName(runDir, 1) },
  ]))
  await start()
  const previousCallCount = browser.calls.length
  await ensureLanesAuthed({ runDir, envInfo, lanes: 5, reservations: [], runCli: browser.runCli })
  expect(browser.calls.slice(previousCallCount).flat()).not.toContain('-s=' + deriveLaneSessionName(runDir, 1))
  expect((await readFile(join(runDir, 'lane_auth.json'), 'utf8'))).not.toContain('synthetic-password')
})

it.each(['batch', 'classic', 'v3'])('%s authentication fences scenario admission and releases after failure', async (route) => {
  const runDir = await temporaryRun()
  const entered = deferred()
  const resume = deferred()
  const pending = dispatchAuthentication(route, runDir, async () => {
    entered.resolve(); await resume.promise
    return { code: 1, stdout: '', stderr: 'synthetic-password' }
  })
  await Promise.race([entered.promise, pending])
  try {
    await expect(appendScenarioStartEvent(runDir, { scenario_id: route, attempt: 1 }))
      .rejects.toThrow(/AUTHENTICATION_IN_PROGRESS/)
    expect(await readEvents(runDir)).toEqual([])
  } finally {
    const failed = expect(pending).rejects.toThrow(/SETUP_BLOCKED/)
    resume.resolve(); await failed
  }
  expect(await readFile(join(runDir, 'lane_auth.json'), 'utf8')).not.toContain('synthetic-password')
  await expect(ensureLanesAuthed({ runDir, envInfo, lanes: 5, runCli: browserBoundary().runCli }))
    .resolves.toMatchObject({ mode: 'parallel' })
})

it.each(['throw', 'fail'])('keeps admission fenced after %s authentication until a successful retry', async (failure) => {
  const runDir = await temporaryRun()
  await ensureLanesAuthed({ runDir, envInfo, lanes: 5, runCli: browserBoundary().runCli })
  await expect(ensureLanesAuthed({ runDir, envInfo, lanes: 5, runCli: async () => {
    if (failure === 'throw') throw new Error('transport failure')
    return { code: 1, stdout: '', stderr: '' }
  } })).rejects.toThrow(/transport failure|SETUP_BLOCKED/)
  await expect(appendScenarioStartEvent(runDir, { scenario_id: 'stale-auth', attempt: 1 }))
    .rejects.toThrow(/AUTHENTICATION_IN_PROGRESS/)
  expect(await readEvents(runDir)).toEqual([])
  await ensureLanesAuthed({ runDir, envInfo, lanes: 5, runCli: browserBoundary().runCli })
  await expect(appendScenarioStartEvent(runDir, { scenario_id: 'fresh-auth', attempt: 1 })).resolves.toBeUndefined()
})

it('retains interrupted admission and authentication fences until explicit recovery', async () => {
  const runDir = await temporaryRun()
  const child = fork(new URL('./fixtures/interruptedAuthentication.mjs', import.meta.url), {
    stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
  })
  try {
    const entered = once(child, 'message')
    child.send({ runDir, envInfo })
    expect((await entered)[0]).toEqual({ status: 'browser-effect-entered' })
  } finally {
    const exited = once(child, 'exit')
    child.kill('SIGKILL'); await exited
  }
  await expect(appendScenarioStartEvent(runDir, { scenario_id: 'interrupted', attempt: 1 }))
    .rejects.toThrow(/AUTHENTICATION_IN_PROGRESS/)
  const browser = browserBoundary()
  await expect(ensureLanesAuthed({ runDir, envInfo, lanes: 5, runCli: browser.runCli }))
    .rejects.toThrow(/AUTHENTICATION_RECOVERY_REQUIRED/)
  expect(browser.calls).toEqual([])
  // Model explicit operator recovery only after outstanding browser effects are settled.
  await unlink(join(runDir, 'lane_auth_inflight.json'))
  await ensureLanesAuthed({ runDir, envInfo, lanes: 5, runCli: browserBoundary().runCli })
  await expect(appendScenarioStartEvent(runDir, { scenario_id: 'recovered', attempt: 1 })).resolves.toBeUndefined()
})

it.each([null, false, {}, { schema_version: 1, state: 'inflight' }])('fails closed for an invalid or interrupted claim %j', async (claim) => {
  const runDir = await temporaryRun()
  await writeFile(join(runDir, 'lane_auth_inflight.json'), JSON.stringify(claim))
  const browser = browserBoundary()
  await expect(ensureLanesAuthed({ runDir, envInfo, lanes: 5, runCli: browser.runCli }))
    .rejects.toThrow(/AUTHENTICATION_RECOVERY_REQUIRED/)
  expect(browser.calls).toEqual([])
  await expect(appendScenarioStartEvent(runDir, { scenario_id: 'invalid-claim', attempt: 1 }))
    .rejects.toThrow(/AUTHENTICATION_IN_PROGRESS/)
})
