import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  verifyRuntimeBoundary, verifyStage7SourceManifest,
} from '../../../../../../tools/cdt-recovery/scripts/lib/evidence/stage7SourceManifest.mjs'
import { verifyStage7FixturePublication } from '../../../../../../tools/cdt-recovery/scripts/lib/evidence/stage7FixturePublication.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const packageRoot = resolve(here, '../../../../../..')
const value = (name) => {
  const index = process.argv.indexOf(name)
  return index >= 0 ? process.argv[index + 1] : null
}
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex')
const send = message => new Promise(resolveSend => {
  if (!process.send) return resolveSend()
  process.send(message, () => resolveSend())
})
const readJson = async path => JSON.parse(await readFile(path, 'utf8'))
const readJsonBytes = async path => {
  const bytes = await readFile(path)
  return { bytes, value: JSON.parse(bytes.toString('utf8')) }
}

async function verifiedInputs() {
  const sourceManifest = await readJson(value('--source-manifest'))
  const fixtureArtifact = await readJsonBytes(value('--fixture-publication'))
  const fixturePublication = fixtureArtifact.value
  if (sha256(fixtureArtifact.bytes) !== value('--expected-fixture-publication-sha256')) {
    throw new Error('Fixture publication digest does not match identity')
  }
  if (fixturePublication.fixtureTreeRevision !== value('--expected-fixture-tree-revision')) {
    throw new Error('Fixture tree revision does not match identity')
  }
  const source = await verifyStage7SourceManifest({ manifest: sourceManifest, packageRoot })
  if (!source.valid) throw new Error(`Source bootstrap verification failed: ${source.state}`)
  const runtime = verifyRuntimeBoundary(sourceManifest.runtimeBoundary)
  if (!runtime.valid) throw new Error(`Runtime bootstrap verification failed: ${runtime.state}`)
  const fixture = await verifyStage7FixturePublication({
    publication: fixturePublication, fixtureRoot: fixturePublication.fixtureRoot,
  })
  if (!fixture.valid) throw new Error(`Fixture bootstrap verification failed: ${fixture.state}`)
  return { sourceManifest, fixturePublication, candidateRevision: source.actual.candidateRevision }
}

async function runPreparedServerBootstrap() {
  const prepared = await verifiedInputs()
  const { startPreparedServerRuntime } = await import('./prepared-server-runtime.mjs')
  const runtime = await startPreparedServerRuntime({
    fixtureRoot: prepared.fixturePublication.fixtureRoot,
    candidateRevision: prepared.candidateRevision,
    host: value('--host') ?? '127.0.0.1', port: Number(value('--port') ?? 0),
  })
  await send({ type: 'ready', url: runtime.url, candidateRevision: prepared.candidateRevision })
  process.on('message', async message => {
    if (message?.type !== 'close') return
    try {
      await runtime.close()
      const closed = await verifiedInputs()
      if (closed.candidateRevision !== prepared.candidateRevision) throw new Error('post-journey source drift')
      await send({ type: 'closed', verified: true })
      process.disconnect?.()
    } catch (error) {
      await send({ type: 'error', error: error.message })
      process.exitCode = 1
      process.disconnect?.()
    }
  })
}

runPreparedServerBootstrap().catch(async error => {
  await send({ type: 'error', error: error.message })
  process.exitCode = 1
  process.disconnect?.()
})
