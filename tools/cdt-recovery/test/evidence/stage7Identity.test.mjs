import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { expect, onTestFinished, test } from 'vitest'
import { runPrepareStage7Capture } from '../../scripts/prepare-stage7-capture.mjs'
import { runStage7Capture } from '../../scripts/lib/evidence/stage7Capture.mjs'
import { readStage7Identity } from '../../scripts/lib/evidence/stage7Identity.mjs'

const sha = (value) => createHash('sha256').update(value).digest('hex')
const sourceIdentity = (staticSha, overrides = {}) => ({
  staticSha,
  snapshotId: 'source-snapshot',
  bundleVersion: 'source-bundle',
  reviewRevision: 11,
  candidateRevision: 'source-candidate',
  ...overrides,
})

async function writeCompleteSource(files) {
  const runtimeBoundary = { node: { version: process.version, platform: process.platform, arch: process.arch } }
  const sourceManifestPath = resolve(files.root, 'source-manifest.json')
  const fixturePublicationPath = resolve(files.root, 'fixture-publication.json')
  const sourcePackageRoot = resolve(files.root, 'source-package')
  const fixtureRoot = resolve(files.root, 'fixture-root')
  const candidateRevision = 'c'.repeat(64)
  const fixtureTreeRevision = 'f'.repeat(64)
  const sourceManifest = {
    schema: 'cdt-stage7-source-manifest/v1', sourcePackageRoot, candidateRevision,
    staticSha: files.staticSha, runtimeBoundary,
    entries: [{ path: 'skills/customer-defect-trends/static/index.html', sha256: files.staticSha }],
  }
  const fixturePublication = {
    schema: 'cdt-stage7-fixture-publication/v1', fixtureRoot, fixtureTreeRevision,
    snapshotId: 'source-snapshot', bundleVersion: 'source-bundle', reviewRevision: 11,
  }
  const sourceManifestBody = `${JSON.stringify(sourceManifest)}\n`
  const fixturePublicationBody = `${JSON.stringify(fixturePublication)}\n`
  await Promise.all([
    mkdir(sourcePackageRoot), mkdir(fixtureRoot),
    writeFile(sourceManifestPath, sourceManifestBody),
    writeFile(fixturePublicationPath, fixturePublicationBody),
  ])
  const source = sourceIdentity(files.staticSha, {
    schema: 'cdt-stage7-source-identity/v1', candidateRevision, fixtureTreeRevision,
    sourceManifestSha256: sha(sourceManifestBody), fixturePublicationSha256: sha(fixturePublicationBody),
    sourceManifestPath, fixturePublicationPath, sourcePackageRoot, fixtureRoot, runtimeBoundary,
  })
  const sourceBody = `${JSON.stringify(source)}\n`
  await writeFile(files.sourcePath, sourceBody)
  return { source, sourceBody }
}

async function workspace() {
  const root = await mkdtemp(`${tmpdir()}/cdt-s7-identity-`)
  onTestFinished(() => rm(root, { recursive: true, force: true }))
  const assetRoot = resolve(root, 'static')
  const sourcePath = resolve(root, 'source-identity.json')
  const outputPath = resolve(root, 'prepared', 'stage7-identity.json')
  const index = '<!doctype html><title>candidate</title>'
  await mkdir(assetRoot, { recursive: true })
  await writeFile(resolve(assetRoot, 'index.html'), index)
  return { root, assetRoot, sourcePath, outputPath, staticSha: sha(index) }
}

async function liveReceipt(observation) {
  const files = await workspace()
  const expected = sourceIdentity(files.staticSha)
  return runStage7Capture({
    stage: '7', mode: 'live', url: 'http://127.0.0.1:4320/?view=statistics',
    outputRoot: resolve(files.root, 'output/customer-defect-trends/recovery/s7'),
    identityPath: files.outputPath,
  }, {
    env: { QA_SKILLS_MAIN_ROOT: files.root }, readIdentity: () => expected,
    probeLive: async () => ({ listening: true }),
    runJourneys: async () => ({ journeys: [{ identity: expected }] }),
    inspect: async () => ({ routes: [], projectionSource: 'persisted-reader', actions: [],
      sourceMode: 'live', expectedIdentity: expected, observedIdentity: { ...expected } }),
    captureEvidence: async () => ({ valid: true, issues: [], receipt: {
      observations: [observation], unresolvedLimits: [], realInstanceAcceptance: true,
    } }),
  })
}

test('prepare Stage7 identity rejects missing and incomplete source identity', async () => {
  const files = await workspace()
  const missing = runPrepareStage7Capture({
    argv: ['--output', files.outputPath], env: { CDT_RECOVERY_ASSET_ROOT: files.assetRoot },
  })
  expect(missing).toMatchObject({ valid: false, exitCode: 2 })
  expect(missing.issues).toMatchObject([{ expected: '--source-identity --output' }])
  await writeFile(files.sourcePath, `${JSON.stringify({
    ...sourceIdentity(files.staticSha), candidateRevision: undefined,
  })}\n`)
  const incomplete = runPrepareStage7Capture({
    argv: ['--source-identity', files.sourcePath, '--output', files.outputPath],
    env: { CDT_RECOVERY_ASSET_ROOT: files.assetRoot },
  })
  expect(incomplete).toMatchObject({ valid: false, exitCode: 3 })
  expect(incomplete.issues.map(({ code }) => code)).toContain('INVALID_CAPTURE_IDENTITY')
  expect(existsSync(files.outputPath)).toBe(false)
  await writeFile(files.sourcePath, `${JSON.stringify({
    schema: 'cdt-stage7-source-identity/v1', ...sourceIdentity(files.staticSha),
  })}\n`)
  const partial = runPrepareStage7Capture({
    argv: ['--source-identity', files.sourcePath, '--output', files.outputPath],
    env: { CDT_RECOVERY_ASSET_ROOT: files.assetRoot },
  })
  expect(partial).toMatchObject({ valid: false, exitCode: 3 })
})

test('prepare Stage7 identity preserves sourceIdentitySha256 and binds distinct source and fixture manifest hashes', async () => {
  const files = await workspace()
  const { source, sourceBody } = await writeCompleteSource(files)
  const result = runPrepareStage7Capture({
    argv: ['--source-identity', files.sourcePath, '--output', files.outputPath],
    env: { CDT_RECOVERY_ASSET_ROOT: files.assetRoot },
  })
  expect(result).toMatchObject({
    valid: true, exitCode: 0,
    identity: { ...source, schema: 'cdt-stage7-capture-identity/v2' },
  })
  expect(JSON.parse(readFileSync(files.outputPath, 'utf8'))).toEqual({
    schema: 'cdt-stage7-capture-identity/v2',
    sourceIdentitySha256: sha(sourceBody),
    sourceManifestSha256: source.sourceManifestSha256,
    fixturePublicationSha256: source.fixturePublicationSha256,
    sourceManifestPath: source.sourceManifestPath,
    fixturePublicationPath: source.fixturePublicationPath,
    sourcePackageRoot: source.sourcePackageRoot,
    fixtureRoot: source.fixtureRoot,
    fixtureTreeRevision: source.fixtureTreeRevision,
    runtimeBoundary: source.runtimeBoundary,
    ...sourceIdentity(files.staticSha, { candidateRevision: source.candidateRevision }),
  })
})

test('readStage7Identity rejects the stale synthetic v1 identity schema', async () => {
  const files = await workspace()
  await writeFile(files.sourcePath, `${JSON.stringify({
    schema: 'cdt-stage7-capture-identity/v1', ...sourceIdentity(files.staticSha),
  })}\n`)
  expect(readStage7Identity(files.sourcePath)).toMatchObject({
    issues: [{ code: 'INVALID_CAPTURE_IDENTITY' }],
  })
})

test('readStage7Identity preserves complete legacy v2 compatibility for live capture', async () => {
  const files = await workspace()
  const identity = {
    schema: 'cdt-stage7-capture-identity/v2', sourceIdentitySha256: 'd'.repeat(64),
    ...sourceIdentity(files.staticSha),
  }
  await writeFile(files.sourcePath, `${JSON.stringify(identity)}\n`)
  expect(readStage7Identity(files.sourcePath)).toEqual({ value: identity })
})

test('Stage7 capture rejects inconsistent per-journey identities', async () => {
  const files = await workspace()
  const expected = sourceIdentity(files.staticSha)
  const request = {
    stage: '7', mode: 'candidate-isolated', url: 'http://127.0.0.1:4327/?view=statistics',
    outputRoot: resolve(files.root, 'output/customer-defect-trends/recovery/s7'),
    identityPath: files.outputPath,
  }
  const result = await runStage7Capture(request, {
    env: { QA_SKILLS_MAIN_ROOT: files.root }, readIdentity: () => expected,
    runJourneys: async () => ({ journeys: [
      { id: 'first', identity: expected },
      { id: 'second', identity: { ...expected, snapshotId: 'other-snapshot' } },
    ] }),
    captureEvidence: async ({ inspect }) => ({
      valid: true, issues: [], receipt: { servedIdentity: (await inspect()).observedIdentity },
    }),
  })
  expect(result).toMatchObject({
    valid: false, issues: [{ code: 'INCONSISTENT_JOURNEY_IDENTITY' }], receipt: null,
  })
})

test.each([
  ['unknown', { source: 'findings.associations', status: 'unknown' }],
  ['unrecognized', { source: 'findings.associations', status: 'stale' }],
  ['absent', { source: 'findings.associations' }],
])('live capture keeps %s source readiness unresolved', async (_label, observation) => {
  const result = await liveReceipt(observation)
  expect(result.receipt.observations).toEqual([observation])
  expect(result.receipt.unresolvedLimits).toContain('live-source-readiness-unresolved')
  expect(result.receipt.e71Accepted).toBe(false)
})

test('live capture keeps measured-empty source readiness eligible', async () => {
  const result = await liveReceipt({
    source: 'findings.associations', status: 'captured', reason: 'measured-empty',
  })
  expect(result.receipt.unresolvedLimits).not.toContain('live-source-readiness-unresolved')
  expect(result.receipt.e71Accepted).toBe(true)
})
