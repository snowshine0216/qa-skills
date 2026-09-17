import { EventEmitter } from 'node:events'
import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, realpath, rename, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { expect, onTestFinished, test } from 'vitest'
import { launchPreparedServer } from '../../../../skills/customer-defect-trends/scripts/test/browser/recovery/prepared-server-launcher.mjs'
import { runPrepareStage7Capture } from '../../scripts/prepare-stage7-capture.mjs'
import { copyStage7Preparation, createStage7Preparation } from './fixtures/stage7Preparation.mjs'

const suffix = 'output/customer-defect-trends/recovery/2026-09-16-stage7/s7/isolated-preparation'
const sha256 = value => createHash('sha256').update(value).digest('hex')

async function workspace() {
  const root = await mkdtemp(`${tmpdir()}/cdt-s7-launcher-`)
  onTestFinished(() => rm(root, { recursive: true, force: true }))
  const requestedMainRoot = resolve(root, 'primary')
  await mkdir(requestedMainRoot, { recursive: true })
  const mainRoot = await realpath(requestedMainRoot)
  const preparationRoot = resolve(mainRoot, suffix)
  return { root, mainRoot, preparationRoot, env: { QA_SKILLS_MAIN_ROOT: mainRoot } }
}

function fakeChild({ candidateRevision, startup = 'ready', close = 'closed', ignoreTerm = false } = {}) {
  const child = new EventEmitter()
  Object.assign(child, { exitCode: null, signalCode: null, killSignals: [], sent: [] })
  const exit = (code = 0, signal = null) => {
    if (child.exitCode != null || child.signalCode != null) return
    child.exitCode = code; child.signalCode = signal; child.emit('exit', code, signal)
  }
  child.kill = signal => {
    child.killSignals.push(signal)
    if (signal === 'SIGTERM' && ignoreTerm) return true
    queueMicrotask(() => exit(null, signal))
    return true
  }
  child.send = message => {
    child.sent.push(message)
    if (message.type === 'close' && close === 'throw') throw new Error('close send failed')
    if (message.type === 'close' && close === 'closed') queueMicrotask(() => {
      child.emit('message', { type: 'closed', verified: true }); exit(0)
    })
    return true
  }
  child.start = () => queueMicrotask(() => {
    if (startup === 'ready') child.emit('message', { type: 'ready', url: 'http://127.0.0.1:4327', candidateRevision })
    if (startup === 'error') child.emit('error', new Error('owned child error'))
    if (startup === 'exit') exit(7)
  })
  return child
}

const runtime = child => ({
  forkChild: () => { child.start(); return child }, readyTimeoutMs: 10, closeTimeoutMs: 10,
  exitTimeoutMs: 10, killGraceMs: 10,
})
const clean = child => ['message', 'exit', 'error'].every(name => child.listenerCount(name) === 0)

test('launcher rejects a complete self-consistent external copied preparation before fork', async () => {
  const files = await workspace()
  await createStage7Preparation(files.preparationRoot)
  const external = await copyStage7Preparation(files.preparationRoot, resolve(files.root, 'external-preparation'))
  let forks = 0
  await expect(launchPreparedServer({ identityPath: external.identityPath, env: files.env,
    runtime: { forkChild: () => { forks += 1 } } })).rejects.toThrow(/Unsafe Stage7 preparation root/)
  expect(forks).toBe(0)
})

test.each(['root', 'ancestor'])('launcher rejects an existing %s symlink before fork', async kind => {
  const files = await workspace()
  await createStage7Preparation(files.preparationRoot)
  const external = resolve(files.root, `external-${kind}`)
  if (kind === 'root') {
    await rename(files.preparationRoot, external)
    await symlink(external, files.preparationRoot)
  } else {
    const ancestor = resolve(files.mainRoot, 'output/customer-defect-trends/recovery')
    await rename(ancestor, external)
    await symlink(external, ancestor)
  }
  let forks = 0
  await expect(launchPreparedServer({ identityPath: resolve(files.preparationRoot, 'stage7-identity.json'),
    env: files.env, runtime: { forkChild: () => { forks += 1 } } })).rejects.toThrow(/symlink|escape/i)
  expect(forks).toBe(0)
})

test('flat source preparation stays live-compatible but isolated launch requires bound provenance', async () => {
  const files = await workspace()
  const assetRoot = resolve(files.root, 'static')
  const sourcePath = resolve(files.preparationRoot, 'flat-source.json')
  const identityPath = resolve(files.preparationRoot, 'stage7-identity.json')
  const index = '<!doctype html><title>flat-live-source</title>'
  const source = { staticSha: sha256(index), snapshotId: 'live-snapshot', bundleVersion: 'live-bundle',
    reviewRevision: 2, candidateRevision: 'live-candidate' }
  await Promise.all([mkdir(assetRoot, { recursive: true }), mkdir(files.preparationRoot, { recursive: true })])
  await Promise.all([writeFile(resolve(assetRoot, 'index.html'), index),
    writeFile(sourcePath, `${JSON.stringify(source)}\n`)])
  expect(runPrepareStage7Capture({
    argv: ['--source-identity', sourcePath, '--output', identityPath],
    env: { CDT_RECOVERY_ASSET_ROOT: assetRoot },
  })).toMatchObject({ valid: true, identity: source })
  let forks = 0
  await expect(launchPreparedServer({ identityPath, env: files.env,
    runtime: { forkChild: () => { forks += 1 } } }))
    .rejects.toThrow(/missing bound provenance/i)
  expect(forks).toBe(0)
})

async function preparedHarness(startup = 'ready', close = 'closed', ignoreTerm = false) {
  const files = await workspace()
  const prepared = await createStage7Preparation(files.preparationRoot)
  const child = fakeChild({ candidateRevision: prepared.sourceManifest.candidateRevision, startup, close, ignoreTerm })
  const launch = () => launchPreparedServer({
    identityPath: prepared.identityPath, env: files.env, runtime: runtime(child),
  })
  return { child, launch }
}

test.each([
  ['ready timeout', 'silent', /timed out waiting for ready/],
  ['child error', 'error', /owned child error/],
  ['early exit', 'exit', /exited before ready/],
])('failed startup owns and reaps child: %s', async (_label, startup, error) => {
  const { child, launch } = await preparedHarness(startup)
  await expect(launch()).rejects.toThrow(error)
  expect(child.exitCode != null || child.signalCode != null).toBe(true)
  expect(clean(child)).toBe(true)
})

test('ready timeout escalates from graceful termination and awaits forced exit', async () => {
  const { child, launch } = await preparedHarness('silent', 'closed', true)
  await expect(launch()).rejects.toThrow(/timed out waiting for ready/)
  expect(child.killSignals).toEqual(['SIGTERM', 'SIGKILL'])
  expect(clean(child)).toBe(true)
})

test('close timeout terminates and awaits the owned child without listeners', async () => {
  const { child, launch } = await preparedHarness('ready', 'silent')
  const harness = await launch()
  await expect(harness.close()).rejects.toThrow(/timed out waiting for closed/)
  expect(child.killSignals.length).toBeGreaterThan(0)
  expect(child.exitCode != null || child.signalCode != null).toBe(true)
  expect(clean(child)).toBe(true)
})

test('close send failure cancels waiters and reaps the owned child', async () => {
  const { child, launch } = await preparedHarness('ready', 'throw')
  const harness = await launch()
  await expect(harness.close()).rejects.toThrow(/close send failed/)
  expect(child.exitCode != null || child.signalCode != null).toBe(true)
  expect(clean(child)).toBe(true)
})

test('successful close awaits owned child exit and removes listeners', async () => {
  const { child, launch } = await preparedHarness()
  const harness = await launch()
  await harness.close()
  expect(child.exitCode).toBe(0)
  expect(clean(child)).toBe(true)
})
