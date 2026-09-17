import { createHash } from 'node:crypto'
import { writeFileSync } from 'node:fs'
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import {
  candidateRevision, measureFrozenPackage,
} from '../../../scripts/lib/evidence/stage7FrozenPackage.mjs'
import { measureFixtureTree } from '../../../scripts/lib/evidence/stage7FixturePublication.mjs'

const HASH = 'a'.repeat(64)
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex')
const body = value => Buffer.from(`${JSON.stringify(value, null, 2)}\n`)
const writeJson = async (path, value) => {
  const bytes = body(value)
  await writeFile(path, bytes)
  return { value, bytes, sha256: sha256(bytes) }
}

function pathsOf(root) {
  return {
    root,
    sourcePackageRoot: resolve(root, 'source-package'),
    fixtureRoot: resolve(root, 'fixture-root'),
    sourceManifestPath: resolve(root, 'source-manifest.json'),
    fixturePublicationPath: resolve(root, 'fixture-publication.json'),
    sourceIdentityPath: resolve(root, 'source-identity.json'),
    identityPath: resolve(root, 'stage7-identity.json'),
  }
}

async function retainIdentities(paths, sourceManifest, fixturePublication) {
  const sourceArtifact = await writeJson(paths.sourceManifestPath, sourceManifest)
  const fixtureArtifact = await writeJson(paths.fixturePublicationPath, fixturePublication)
  const provenance = {
    sourceManifestSha256: sourceArtifact.sha256,
    fixturePublicationSha256: fixtureArtifact.sha256,
    sourceManifestPath: paths.sourceManifestPath,
    fixturePublicationPath: paths.fixturePublicationPath,
    sourcePackageRoot: paths.sourcePackageRoot,
    fixtureRoot: paths.fixtureRoot,
    fixtureTreeRevision: fixturePublication.fixtureTreeRevision,
    runtimeBoundary: sourceManifest.runtimeBoundary,
  }
  const fields = {
    staticSha: HASH, snapshotId: 'fixture-snapshot', bundleVersion: 'fixture-bundle',
    reviewRevision: 1, candidateRevision: sourceManifest.candidateRevision,
  }
  const sourceIdentity = await writeJson(paths.sourceIdentityPath, {
    schema: 'cdt-stage7-source-identity/v1', ...fields, ...provenance,
  })
  await writeJson(paths.identityPath, {
    schema: 'cdt-stage7-capture-identity/v2', sourceIdentitySha256: sourceIdentity.sha256,
    ...provenance, ...fields,
  })
  return { ...paths, sourceManifest, fixturePublication }
}

export async function createStage7Preparation(root) {
  const paths = pathsOf(root)
  const bootstrap = resolve(paths.sourcePackageRoot,
    'skills/customer-defect-trends/scripts/test/browser/recovery/prepared-server-bootstrap.mjs')
  await Promise.all([
    mkdir(resolve(bootstrap, '..'), { recursive: true }), mkdir(paths.fixtureRoot, { recursive: true }),
  ])
  await Promise.all([writeFile(bootstrap, 'process.exit(1)\n'), writeFile(resolve(paths.fixtureRoot, 'fixture.json'), '{}\n')])
  const measured = await measureFrozenPackage({ packageRoot: paths.sourcePackageRoot })
  const fixture = await measureFixtureTree(paths.fixtureRoot)
  return retainIdentities(paths, {
    schema: 'cdt-stage7-source-manifest/v1', sourcePackageRoot: paths.sourcePackageRoot,
    staticSha: HASH, runtimeBoundary: {}, ...measured,
  }, {
    schema: 'cdt-stage7-fixture-publication/v1', fixtureRoot: paths.fixtureRoot, ...fixture,
    snapshotId: 'fixture-snapshot', bundleVersion: 'fixture-bundle', reviewRevision: 1,
  })
}

export async function copyStage7Preparation(sourceRoot, targetRoot) {
  await cp(sourceRoot, targetRoot, { recursive: true })
  const paths = pathsOf(targetRoot)
  const sourceManifest = JSON.parse(await readFile(paths.sourceManifestPath, 'utf8'))
  const fixturePublication = JSON.parse(await readFile(paths.fixturePublicationPath, 'utf8'))
  return retainIdentities(paths,
    { ...sourceManifest, sourcePackageRoot: paths.sourcePackageRoot },
    { ...fixturePublication, fixtureRoot: paths.fixtureRoot })
}

export async function copyRealStage7Preparation(sourceRoot, targetRoot, worktreeRoot) {
  await cp(sourceRoot, targetRoot, { recursive: true })
  const paths = pathsOf(targetRoot)
  const [sourceManifest, fixturePublication, sourceIdentity, identity] = await Promise.all([
    readFile(paths.sourceManifestPath, 'utf8').then(JSON.parse),
    readFile(paths.fixturePublicationPath, 'utf8').then(JSON.parse),
    readFile(paths.sourceIdentityPath, 'utf8').then(JSON.parse),
    readFile(paths.identityPath, 'utf8').then(JSON.parse),
  ])
  const bootstrapPath = 'skills/customer-defect-trends/scripts/test/browser/recovery/prepared-server-bootstrap.mjs'
  const bootstrapBytes = await readFile(resolve(worktreeRoot, bootstrapPath))
  await writeFile(resolve(paths.sourcePackageRoot, bootstrapPath), bootstrapBytes)
  const entries = sourceManifest.entries.map(row => row.path === bootstrapPath
    ? { ...row, byteLength: bootstrapBytes.length, sha256: sha256(bootstrapBytes) } : row)
  const nextSource = { ...sourceManifest, sourcePackageRoot: paths.sourcePackageRoot,
    entries, candidateRevision: candidateRevision(entries) }
  const nextFixture = { ...fixturePublication, fixtureRoot: paths.fixtureRoot }
  const sourceArtifact = await writeJson(paths.sourceManifestPath, nextSource)
  const fixtureArtifact = await writeJson(paths.fixturePublicationPath, nextFixture)
  const provenance = {
    sourceManifestSha256: sourceArtifact.sha256, fixturePublicationSha256: fixtureArtifact.sha256,
    sourceManifestPath: paths.sourceManifestPath, fixturePublicationPath: paths.fixturePublicationPath,
    sourcePackageRoot: paths.sourcePackageRoot, fixtureRoot: paths.fixtureRoot,
    fixtureTreeRevision: nextFixture.fixtureTreeRevision, runtimeBoundary: nextSource.runtimeBoundary,
  }
  const nextSourceIdentity = await writeJson(paths.sourceIdentityPath, {
    ...sourceIdentity, ...provenance, candidateRevision: nextSource.candidateRevision,
  })
  await writeJson(paths.identityPath, {
    ...identity, ...provenance, sourceIdentitySha256: nextSourceIdentity.sha256,
    candidateRevision: nextSource.candidateRevision,
  })
  return { ...paths, sourceManifest: nextSource, fixturePublication: nextFixture }
}

export async function fixtureRaceMutation(paths) {
  const publication = JSON.parse(await readFile(paths.fixturePublicationPath, 'utf8'))
  const marker = Buffer.from('{"race":true}\n')
  const entry = { path: 'race-marker.json', byteLength: marker.length, sha256: sha256(marker) }
  const entries = [...publication.entries, entry]
    .sort((left, right) => left.path < right.path ? -1 : left.path > right.path ? 1 : 0)
  const fixtureTreeRevision = sha256(JSON.stringify({ schema: 'cdt-stage7-fixture-tree/v1', entries }))
  const next = Buffer.from(`${JSON.stringify({ ...publication, entries, fixtureTreeRevision }, null, 2)}\n`)
  return () => {
    writeFileSync(resolve(paths.fixtureRoot, entry.path), marker)
    writeFileSync(paths.fixturePublicationPath, next)
  }
}
