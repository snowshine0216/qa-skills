import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, onTestFinished, test } from 'vitest'
import { NODE_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'
import { PILOT_KEYS, SOURCE_FAMILIES } from './fixtures/stage4CaptureFixture.mjs'

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..')
const script = resolve(repositoryRoot, 'tools/cdt-recovery/scripts/prepare-stage4-capture.mjs')
const sha = value => createHash('sha256').update(value).digest('hex')
const write = (path, value) => {
  mkdirSync(dirname(path), { recursive: true })
  const body = typeof value === 'string' ? value : `${JSON.stringify(value, null, 2)}\n`
  writeFileSync(path, body)
  return { path, digest: sha(typeof value === 'string' ? value : `${JSON.stringify(value, null, 2)}\n`) }
}

function writePackets(root) {
  return Object.fromEntries(PILOT_KEYS.map(key => {
    const packet = {
      schemaVersion: 'customer-defect-trends-case/v1', caseKey: key,
      context: { snapshotId: 'snap-1', reviewRevision: 3, lineageRevision: 'lin-1', featureRelease: null, bundleVersion: null, caseRevision: sha(`rev:${key}`), definitionVersion: 'customer-origins/v1' },
      artifactDigest: sha(`art:${key}`),
      evidenceRevisionRefs: {
        lookupDigest: sha(`lookup:${key}`), requirementDigest: sha(`req:${key}`),
        attemptDigest: sha(`attempt:${key}`), cellDigest: sha(`cell:${key}`),
      },
    }
    return [key, { packet, file: write(join(root, 'packets', `${key}.json`), packet) }]
  }))
}

function sourceManifestOf(owned) {
  return {
    schemaVersion: 'customer-defect-trends-historical-source-manifest/v1',
    ownedSources: owned.map(row => ({ path: row.path, sha256: row.digest, family: row.family, caseKey: row.caseKey })),
    cases: PILOT_KEYS.map(key => ({
      caseKey: key, caseRevision: sha(`rev:${key}`),
      sourceFamilies: SOURCE_FAMILIES.map(family => {
        const row = owned.find(item => item.caseKey === key && item.family === family)
        return { family, locators: [{ path: row.path, digest: row.digest }], scope: key, prerequisiteState: 'ready' }
      }),
    })),
  }
}

function publicationOf(packets) {
  return {
    schema: 'cdt-stage4-publication-receipt/v1', candidateRevision: sha('owned-candidate'),
    snapshotId: 'snap-1', reviewRevision: 3, bundleVersion: 'bundle-1',
    originContext: {
      snapshotId: 'snap-1', reviewRevision: 3, lineageRevision: 'lin-1',
      featureRelease: null, bundleVersion: null, caseRevision: null, definitionVersion: 'customer-origins/v1',
    },
    casePins: Object.fromEntries(PILOT_KEYS.map(key => [key, {
      caseRevision: packets[key].packet.context.caseRevision, artifactDigest: packets[key].packet.artifactDigest,
      packetPath: packets[key].file.path, packetDigest: packets[key].file.digest,
    }])),
    testEvidencePins: Object.fromEntries(PILOT_KEYS.map(key => [key, { ...packets[key].packet.evidenceRevisionRefs }])),
    releaseBundlePins: { release: '25.11', version: 'bundle-1', digest: sha('bundle-bytes') },
    receipt: { atomicDualPointer: false, release: { status: 'bundle-published', resultVersion: 'bundle-1' } },
  }
}

async function identityFixture() {
  const root = await mkdtemp(join(tmpdir(), 'cdt-s4-identity-'))
  onTestFinished(() => rm(root, { recursive: true, force: true }))
  const assetRoot = join(root, 'static')
  for (const [rel, body] of [
    ['index.html', '<!doctype html><title>s4-identity</title>'],
    ['investigation/events.mjs', 'export {}\n'], ['investigation/render.mjs', 'export {}\n'],
    ['investigation/investigation.css', 'body{}\n'], ['test-evidence/matrix.mjs', 'export {}\n'],
    ['test-evidence/matrix.css', '.m{}\n'],
  ]) write(join(assetRoot, rel), body)
  const owned = PILOT_KEYS.flatMap(key => SOURCE_FAMILIES.map(family => (
    { family, caseKey: key, ...write(join(root, 'sources', key, `${family}.json`), { pin: `${key}:${family}` }) }
  )))
  const packets = writePackets(root)
  const sourceManifest = sourceManifestOf(owned)
  const publication = publicationOf(packets)
  return {
    root, assetRoot, sourceManifest, publication,
    sourceManifestPath: write(join(root, 'source-manifest.json'), sourceManifest).path,
    publicationPath: write(join(root, 'publication-receipt.json'), publication).path,
    outputPath: join(root, 'capture-identity.json'), headSha: 'b'.repeat(40),
  }
}

function writeReachableGraph(assetRoot) {
  const index = '<!doctype html><link rel="stylesheet" href="/theme.css"><script type="module" src="/app.js"></script>'
  const app = "import { mark } from './charts/bar.mjs'\nimport '/origins/focus.mjs'\n"
  const bar = 'export const mark = 1\n'
  const focus = 'export {}\n'
  const theme = 'body{color:#111}\n'
  const orphan = 'export const unused = true\n'
  return {
    index: write(join(assetRoot, 'index.html'), index),
    app: write(join(assetRoot, 'app.js'), app),
    bar: write(join(assetRoot, 'charts/bar.mjs'), bar),
    focus: write(join(assetRoot, 'origins/focus.mjs'), focus),
    theme: write(join(assetRoot, 'theme.css'), theme),
    orphan: write(join(assetRoot, 'orphan.js'), orphan),
  }
}

describe('stage 4 capture identity', () => {
  test('capture identity is independently built from retained pins and rejects drift', async () => {
    const files = await identityFixture()
    const { prepareStage4CaptureIdentity, validateStage4CaptureIdentity } = await import('../../scripts/lib/evidence/stage4Identity.mjs')
    const prepared = prepareStage4CaptureIdentity({
      sourceManifestPath: files.sourceManifestPath,
      publicationReceiptPath: files.publicationPath,
      outputPath: files.outputPath,
      assetRoot: files.assetRoot,
      readHead: () => files.headSha,
    })
    expect(prepared.valid).toBe(true)
    expect(prepared.identity.headSha).toBe(files.headSha)
    expect(prepared.identity.headSha).not.toBe(prepared.identity.ownedSourceManifestDigest)
    expect(prepared.identity.candidateRevision).not.toBe(prepared.identity.headSha)
    expect(prepared.identity.staticSha).toBe(sha('<!doctype html><title>s4-identity</title>'))
    expect(prepared.identity.casePins['BCIN-6936'].caseRevision).toBe(files.publication.casePins['BCIN-6936'].caseRevision)
    expect(JSON.stringify(prepared.identity)).not.toMatch(/"body"|"comments"|sk-live|customer-raw/)
    expect(prepared.identity).not.toHaveProperty('packets')
    const observed = {
      candidateRevision: prepared.identity.candidateRevision,
      staticSha: prepared.identity.staticSha,
      snapshotId: prepared.identity.snapshotId,
      bundleVersion: prepared.identity.bundleVersion,
      reviewRevision: prepared.identity.reviewRevision,
      originContext: prepared.identity.originContext,
      assetSet: prepared.identity.assetSet,
      casePins: prepared.identity.casePins,
    }
    const matched = validateStage4CaptureIdentity({
      identity: prepared.identity, observed, sourceManifestPath: files.sourceManifestPath,
      publicationReceiptPath: files.publicationPath, assetRoot: files.assetRoot, readHead: () => files.headSha,
    })
    expect(matched.valid).toBe(true)
    const drifted = validateStage4CaptureIdentity({
      identity: prepared.identity,
      observed: { ...observed, staticSha: 'c'.repeat(64) },
      sourceManifestPath: files.sourceManifestPath, publicationReceiptPath: files.publicationPath,
      assetRoot: files.assetRoot, readHead: () => files.headSha,
    })
    expect(drifted.valid).toBe(false)
    expect(drifted.issues.map(({ code }) => code)).toEqual(expect.arrayContaining(['IDENTITY_DRIFT']))
    const swapped = validateStage4CaptureIdentity({
      identity: prepared.identity,
      observed: {
        ...observed,
        casePins: {
          ...observed.casePins,
          'BCIN-6936': observed.casePins['BCIN-6968'],
          'BCIN-6968': observed.casePins['BCIN-6936'],
        },
      },
      sourceManifestPath: files.sourceManifestPath, publicationReceiptPath: files.publicationPath,
      assetRoot: files.assetRoot, readHead: () => files.headSha,
    })
    expect(swapped.issues.map(({ code }) => code)).toEqual(expect.arrayContaining(['IDENTITY_DRIFT']))
    const originalSource = readFileSync(files.sourceManifest.ownedSources[0].path)
    writeFileSync(files.sourceManifest.ownedSources[0].path, '{"pin":"corrupt"}\n')
    const corrupt = prepareStage4CaptureIdentity({
      sourceManifestPath: files.sourceManifestPath, publicationReceiptPath: files.publicationPath,
      outputPath: join(files.root, 'corrupt-identity.json'), assetRoot: files.assetRoot, readHead: () => files.headSha,
    })
    expect(corrupt.valid).toBe(false)
    expect(corrupt.issues.map(({ code }) => code)).toEqual(expect.arrayContaining(['DIGEST_MISMATCH']))
    writeFileSync(files.sourceManifest.ownedSources[0].path, originalSource)
    const missingFamilyPub = JSON.parse(readFileSync(files.publicationPath, 'utf8'))
    const collapsedPub = {
      ...missingFamilyPub,
      casePins: Object.fromEntries(PILOT_KEYS.map(key => [key, {
        ...missingFamilyPub.casePins[key], caseRevision: missingFamilyPub.releaseBundlePins.digest,
      }])),
    }
    const collapsedPath = join(files.root, 'collapsed-publication.json')
    writeFileSync(collapsedPath, `${JSON.stringify(collapsedPub, null, 2)}\n`)
    const collapsed = prepareStage4CaptureIdentity({
      sourceManifestPath: files.sourceManifestPath, publicationReceiptPath: collapsedPath,
      outputPath: join(files.root, 'collapsed-identity.json'), assetRoot: files.assetRoot, readHead: () => files.headSha,
    })
    expect(collapsed.valid).toBe(false)
    expect(collapsed.issues.map(({ code }) => code)).toEqual(expect.arrayContaining(['CASE_BUNDLE_REVISION_COLLAPSE']))
    const cli = execFileSync(process.execPath, [
      script, '--source-manifest', files.sourceManifestPath,
      '--publication-receipt', files.publicationPath, '--output', join(files.root, 'cli-identity.json'),
    ], {
      cwd: repositoryRoot, encoding: 'utf8', timeout: NODE_TIMEOUT_MS, env: {
        ...process.env, CDT_RECOVERY_ASSET_ROOT: files.assetRoot, CDT_RECOVERY_HEAD_SHA: files.headSha,
      },
    })
    const cliResult = JSON.parse(cli.trim().split('\n').at(-1))
    expect(cliResult.valid).toBe(true)
    const written = JSON.parse(readFileSync(join(files.root, 'cli-identity.json'), 'utf8'))
    expect(written.headSha).toBe(files.headSha)
    expect(written.ownedSourceManifestDigest).not.toBe(written.headSha)
  })

  test('reachable imported assets are pinned and unreferenced extras are not', async () => {
    const files = await identityFixture()
    const graph = writeReachableGraph(files.assetRoot)
    const { prepareStage4CaptureIdentity } = await import('../../scripts/lib/evidence/stage4Identity.mjs')
    const prepared = prepareStage4CaptureIdentity({
      sourceManifestPath: files.sourceManifestPath,
      publicationReceiptPath: files.publicationPath,
      outputPath: files.outputPath,
      assetRoot: files.assetRoot,
      readHead: () => files.headSha,
    })
    expect(prepared.valid).toBe(true)
    expect(prepared.identity.assetSet.index).toEqual({ path: '/', sha256: graph.index.digest })
    expect(prepared.identity.assetSet.scripts).toEqual([
      { path: '/app.js', sha256: graph.app.digest },
      { path: '/charts/bar.mjs', sha256: graph.bar.digest },
      { path: '/investigation/events.mjs', sha256: sha('export {}\n') },
      { path: '/investigation/render.mjs', sha256: sha('export {}\n') },
      { path: '/origins/focus.mjs', sha256: graph.focus.digest },
      { path: '/test-evidence/matrix.mjs', sha256: sha('export {}\n') },
    ])
    expect(prepared.identity.assetSet.styles).toEqual([
      { path: '/investigation/investigation.css', sha256: sha('body{}\n') },
      { path: '/test-evidence/matrix.css', sha256: sha('.m{}\n') },
      { path: '/theme.css', sha256: graph.theme.digest },
    ])
    expect(prepared.identity.assetSet.scripts.map(row => row.path)).not.toContain('/orphan.js')
    expect(graph.orphan.digest).toHaveLength(64)
  })

  test('declared served aliases in the import graph are pinned with their real file hashes', async () => {
    const files = await identityFixture()
    write(join(files.assetRoot, 'index.html'), '<!doctype html><script type="module" src="/release.mjs"></script>')
    write(join(files.assetRoot, 'release.mjs'), "import '/scripts/lib/series/defectRelease.mjs'\n")
    write(join(files.assetRoot, 'unrelated-alias-bait.mjs'), 'export {}\n')
    const realAlias = resolve(
      repositoryRoot, 'skills/customer-defect-trends/scripts/lib/series/defectRelease.mjs',
    )
    const { prepareStage4CaptureIdentity } = await import('../../scripts/lib/evidence/stage4Identity.mjs')
    const prepared = prepareStage4CaptureIdentity({
      sourceManifestPath: files.sourceManifestPath,
      publicationReceiptPath: files.publicationPath,
      outputPath: files.outputPath,
      assetRoot: files.assetRoot,
      readHead: () => files.headSha,
    })
    expect(prepared.valid).toBe(true)
    expect(prepared.identity.assetSet.scripts).toEqual(expect.arrayContaining([
      { path: '/scripts/lib/series/defectRelease.mjs', sha256: sha(readFileSync(realAlias)) },
    ]))
    expect(prepared.identity.assetSet.scripts.map(row => row.path)).not.toContain('/scripts/lib/overlay/rcaLabels.mjs')
    expect(prepared.identity.assetSet.scripts.map(row => row.path)).not.toContain('/unrelated-alias-bait.mjs')
  })
})
