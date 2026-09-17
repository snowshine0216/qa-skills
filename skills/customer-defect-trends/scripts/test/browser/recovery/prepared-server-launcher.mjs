import { createHash } from 'node:crypto'
import { fork } from 'node:child_process'
import { lstatSync, realpathSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { verifyStage7SourceManifest } from '../../../../../../tools/cdt-recovery/scripts/lib/evidence/stage7SourceManifest.mjs'
import {
  deriveStage7PreparationPaths, verifyStage7FixturePublication,
} from '../../../../../../tools/cdt-recovery/scripts/lib/evidence/stage7FixturePublication.mjs'

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex')
const readJsonBytes = async path => {
  const bytes = await readFile(path)
  return { bytes, value: JSON.parse(bytes.toString('utf8')) }
}
const exited = child => child.exitCode != null || child.signalCode != null

function sanitizedEnv(env) {
  const blocked = new Set([
    'CDT_RECOVERY_CANDIDATE_REVISION', 'CDT_RECOVERY_EXPECTED_REVISION',
    'CDT_RECOVERY_BUNDLE_VERSION', 'GIT_COMMIT',
  ])
  return Object.fromEntries(Object.entries(env).filter(([key]) => !blocked.has(key)))
}

function waitForMessage(child, type, timeout) {
  let cancel = () => {}
  const promise = new Promise((resolveWait, reject) => {
    let settled = false
    const finish = callback => {
      if (settled) return
      settled = true
      clearTimeout(timer); child.off('message', message); child.off('exit', exit); child.off('error', error)
      callback()
    }
    const message = value => {
      if (value?.type === 'error') return finish(() => reject(new Error(value.error)))
      if (value?.type === type) finish(() => resolveWait(value))
    }
    const exit = (code, signal) => finish(() => reject(
      new Error(`Prepared server exited before ${type}: ${code ?? signal}`)))
    const error = cause => finish(() => reject(cause))
    const timer = setTimeout(() => finish(() => reject(
      new Error(`Prepared server timed out waiting for ${type}`))), timeout)
    cancel = cause => finish(() => reject(cause))
    child.on('message', message); child.on('exit', exit); child.on('error', error)
  })
  return Object.assign(promise, { cancel })
}

function waitForExit(child, timeout) {
  if (exited(child)) return Object.assign(Promise.resolve(), { cancel: () => {} })
  let cancel = () => {}
  const promise = new Promise((resolveWait, reject) => {
    let settled = false
    const finish = callback => {
      if (settled) return
      settled = true
      clearTimeout(timer); child.off('exit', exit); child.off('error', error); callback()
    }
    const exit = () => finish(resolveWait)
    const error = cause => finish(() => reject(cause))
    const timer = setTimeout(() => finish(() => reject(
      new Error('Prepared server timed out waiting for exit'))), timeout)
    cancel = cause => finish(() => reject(cause))
    child.on('exit', exit); child.on('error', error)
  })
  return Object.assign(promise, { cancel })
}

async function signalAndWait(child, signal, timeout) {
  if (exited(child)) return
  const exit = waitForExit(child, timeout)
  try { child.kill(signal) }
  catch (error) { exit.cancel(error); await exit.catch(() => {}); throw error }
  await exit
}

async function terminateOwnedChild(child, runtime) {
  if (exited(child)) return
  try { await signalAndWait(child, 'SIGTERM', runtime.killGraceMs) }
  catch {
    if (!exited(child)) await signalAndWait(child, 'SIGKILL', runtime.killGraceMs)
  }
}

const ISOLATED_PROVENANCE = Object.freeze([
  'sourceManifestSha256', 'fixturePublicationSha256', 'sourceManifestPath',
  'fixturePublicationPath', 'sourcePackageRoot', 'fixtureRoot',
  'fixtureTreeRevision', 'runtimeBoundary',
])

function fixedLocators(identity, paths) {
  for (const name of ['sourcePackageRoot', 'fixtureRoot', 'sourceManifestPath', 'fixturePublicationPath']) {
    const path = paths[name]
    if (resolve(identity[name]) !== path) throw new Error(`Unsafe prepared locator: ${name}`)
    if (lstatSync(path).isSymbolicLink()
      || !realpathSync(path).startsWith(`${realpathSync(paths.preparationRoot)}/`)) {
      throw new Error(`Escaped prepared locator: ${name}`)
    }
  }
}

async function verifiedPreparation(identityPath, env, runtime) {
  const paths = deriveStage7PreparationPaths({
    preparationRoot: resolve(identityPath, '..'), env,
    authorizedRoot: runtime.authorizedRoot, trustedRoot: runtime.trustedRoot,
  })
  if (resolve(identityPath) !== paths.stage7IdentityPath) throw new Error('Unsafe Stage7 identity path')
  const identity = (await readJsonBytes(identityPath)).value
  if (identity.schema !== 'cdt-stage7-capture-identity/v2') throw new Error('Invalid Stage7 identity')
  if (!ISOLATED_PROVENANCE.every(field => identity[field] != null)) {
    throw new Error('Candidate-isolated identity missing bound provenance')
  }
  fixedLocators(identity, paths)
  const [source, fixture] = await Promise.all([
    readJsonBytes(paths.sourceManifestPath), readJsonBytes(paths.fixturePublicationPath),
  ])
  if (sha256(source.bytes) !== identity.sourceManifestSha256
    || sha256(fixture.bytes) !== identity.fixturePublicationSha256) {
    throw new Error('Prepared manifest digest mismatch')
  }
  if (resolve(source.value.sourcePackageRoot ?? '') !== paths.sourcePackageRoot
    || resolve(fixture.value.fixtureRoot ?? '') !== paths.fixtureRoot) {
    throw new Error('Prepared manifest locator mismatch')
  }
  const [sourceCheck, fixtureCheck] = await Promise.all([
    verifyStage7SourceManifest({ manifest: source.value, packageRoot: paths.sourcePackageRoot }),
    verifyStage7FixturePublication({ publication: fixture.value, fixtureRoot: paths.fixtureRoot }),
  ])
  if (!sourceCheck.valid || !fixtureCheck.valid) throw new Error('Prepared tree verification failed')
  if (sourceCheck.actual.candidateRevision !== identity.candidateRevision) {
    throw new Error('Prepared candidate revision mismatch')
  }
  return { identity, paths }
}

const runtimeOptions = runtime => ({
  forkChild: runtime.forkChild ?? fork,
  readyTimeoutMs: runtime.readyTimeoutMs ?? 30_000,
  closeTimeoutMs: runtime.closeTimeoutMs ?? 30_000,
  exitTimeoutMs: runtime.exitTimeoutMs ?? 5_000,
  killGraceMs: runtime.killGraceMs ?? 2_000,
  authorizedRoot: runtime.authorizedRoot,
  trustedRoot: runtime.trustedRoot,
})

async function closeOwnedChild(child, runtime) {
  try {
    const closed = waitForMessage(child, 'closed', runtime.closeTimeoutMs)
    try { child.send({ type: 'close' }) } catch (error) { closed.cancel(error) }
    await closed
    try { await waitForExit(child, runtime.exitTimeoutMs) }
    catch { await terminateOwnedChild(child, runtime) }
  } catch (error) {
    await terminateOwnedChild(child, runtime)
    throw error
  }
}

export async function launchPreparedServer({
  identityPath, host = '127.0.0.1', port = 0, env = process.env, runtime = {},
}) {
  const io = runtimeOptions(runtime)
  const prepared = await verifiedPreparation(identityPath, env, io)
  const bootstrap = resolve(prepared.paths.sourcePackageRoot,
    'skills/customer-defect-trends/scripts/test/browser/recovery/prepared-server-bootstrap.mjs')
  const child = io.forkChild(bootstrap, [
    '--source-manifest', prepared.paths.sourceManifestPath,
    '--fixture-publication', prepared.paths.fixturePublicationPath,
    '--expected-fixture-publication-sha256', prepared.identity.fixturePublicationSha256,
    '--expected-fixture-tree-revision', prepared.identity.fixtureTreeRevision,
    '--host', host, '--port', String(port),
  ], { cwd: prepared.paths.sourcePackageRoot, env: sanitizedEnv(env), stdio: ['ignore', 'pipe', 'pipe', 'ipc'] })
  try {
    const ready = await waitForMessage(child, 'ready', io.readyTimeoutMs)
    if (ready.candidateRevision !== prepared.identity.candidateRevision) {
      throw new Error('Child candidate revision mismatch')
    }
    return { url: ready.url, targetUrl: ready.url, mode: 'candidate-isolated',
      projectionSource: 'persisted-reader', outputRoot: null,
      close: () => closeOwnedChild(child, io) }
  } catch (error) {
    await terminateOwnedChild(child, io)
    throw error
  }
}
