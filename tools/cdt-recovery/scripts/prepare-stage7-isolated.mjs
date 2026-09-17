import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { resolveMainRepoRoot } from '../../../lib/run-trace/paths.mjs'
import { buildStage7SourceManifest, verifyStage7SourceManifest } from './lib/evidence/stage7SourceManifest.mjs'
import { materializeStage7SourcePackage } from './lib/evidence/stage7FrozenPackage.mjs'
import {
  deriveStage7PreparationPaths, verifyStage7FixturePublication, writeStage7FixturePublication,
} from './lib/evidence/stage7FixturePublication.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex')
const jsonBytes = value => Buffer.from(`${JSON.stringify(value, null, 2)}\n`)
const issue = (code, actual) => ({ code, requirementId: 'R15', evidenceId: 'E7.1', actual })

function parseArgv(argv) {
  return argv.length === 2 && argv[0] === '--preparation-root' && argv[1]
    ? { preparationRoot: resolve(argv[1]) } : null
}

async function assertFresh(root) {
  if (!existsSync(root)) return
  const entries = await readdir(root)
  if (entries.length) throw new Error(`Stage7 preparation already exists: ${root}`)
}

async function prepareFixture(paths, repoRoot) {
  const persistedPath = resolve(repoRoot,
    'skills/customer-defect-trends/scripts/test/browser/recovery/persisted-server.mjs')
  const { startPersistedServer } = await import(pathToFileURL(persistedPath).href)
  const started = await startPersistedServer({
    outputRoot: paths.fixtureRoot, host: '127.0.0.1', port: 0,
    seedOrigins: true, seedInvestigation: true, seedApplicability: true,
    seedFindings: true, seedConflict: true, seedMetrics: true,
  })
  try {
    return {
      snapshotId: started.identity.snapshotId,
      bundleVersion: started.identity.bundleVersion,
      reviewRevision: started.identity.reviewRevision,
    }
  } finally { await started.close() }
}

async function persist(path, value) {
  const bytes = jsonBytes(value)
  await writeFile(path, bytes)
  return { bytes, sha256: sha256(bytes) }
}

export async function runPrepareStage7Isolated({
  argv = process.argv.slice(2), env = process.env, repoRoot = ROOT, authorizedRoot,
} = {}) {
  const parsed = parseArgv(argv)
  if (!parsed) return { valid: false, exitCode: 2, issues: [issue('INVALID_PREPARE_INVOCATION', argv)] }
  try {
    const paths = deriveStage7PreparationPaths({ ...parsed, authorizedRoot, env })
    await assertFresh(paths.preparationRoot)
    await mkdir(paths.preparationRoot, { recursive: true })
    const sourceManifest = await buildStage7SourceManifest({
      repoRoot, sourcePackageRoot: paths.sourcePackageRoot,
      runtimeRoot: resolveMainRepoRoot({ env }),
    })
    await materializeStage7SourcePackage({
      repoRoot, packageRoot: paths.sourcePackageRoot, entries: sourceManifest.entries,
    })
    const sourceCheck = await verifyStage7SourceManifest({
      manifest: sourceManifest, packageRoot: paths.sourcePackageRoot,
    })
    if (!sourceCheck.valid) throw new Error(`Source package verification failed: ${sourceCheck.state}`)
    const sourceArtifact = await persist(paths.sourceManifestPath, sourceManifest)
    const pins = await prepareFixture(paths, repoRoot)
    const fixturePublication = await writeStage7FixturePublication({
      path: paths.fixturePublicationPath, fixtureRoot: paths.fixtureRoot, pins,
    })
    const fixtureBytes = await readFile(paths.fixturePublicationPath)
    const fixtureCheck = await verifyStage7FixturePublication({
      publication: fixturePublication, fixtureRoot: paths.fixtureRoot,
    })
    const finalSource = await verifyStage7SourceManifest({
      manifest: sourceManifest, packageRoot: paths.sourcePackageRoot,
    })
    if (!fixtureCheck.valid || !finalSource.valid) throw new Error('Prepared tree drifted during fixture seed')
    const sourceIdentity = {
      schema: 'cdt-stage7-source-identity/v1',
      staticSha: sourceManifest.staticSha,
      snapshotId: pins.snapshotId, bundleVersion: pins.bundleVersion,
      reviewRevision: pins.reviewRevision, candidateRevision: sourceManifest.candidateRevision,
      sourceManifestSha256: sourceArtifact.sha256,
      fixturePublicationSha256: sha256(fixtureBytes),
      sourceManifestPath: paths.sourceManifestPath,
      fixturePublicationPath: paths.fixturePublicationPath,
      sourcePackageRoot: paths.sourcePackageRoot,
      fixtureRoot: paths.fixtureRoot,
      fixtureTreeRevision: fixturePublication.fixtureTreeRevision,
      runtimeBoundary: sourceManifest.runtimeBoundary,
    }
    await persist(paths.sourceIdentityPath, sourceIdentity)
    return { valid: true, exitCode: 0, paths, sourceIdentity }
  } catch (error) {
    return { valid: false, exitCode: 3, issues: [issue('PREPARE_STAGE7_ISOLATED_FAILED', error.message)] }
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const result = await runPrepareStage7Isolated()
  process.stdout.write(`${JSON.stringify(result)}\n`)
  process.exitCode = result.exitCode
}
