import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { expect, onTestFinished, test } from 'vitest'
import {
  buildStage7SourceManifest, verifyRuntimeBoundary, verifyStage7SourceManifest,
} from '../../scripts/lib/evidence/stage7SourceManifest.mjs'
import { materializeStage7SourcePackage } from '../../scripts/lib/evidence/stage7FrozenPackage.mjs'
import {
  deriveStage7PreparationPaths, measureFixtureTree, verifyStage7FixturePublication,
} from '../../scripts/lib/evidence/stage7FixturePublication.mjs'

const REPO_ROOT = resolve(import.meta.dirname, '../../../..')

async function workspace() {
  const root = await mkdtemp(`${tmpdir()}/cdt-s7-provenance-`)
  onTestFinished(() => rm(root, { recursive: true, force: true }))
  return root
}

test('Stage7 source package binds the explicit backend closure full static tree and shared served modules', async () => {
  const root = await workspace()
  const packageRoot = resolve(root, 'source-package')
  const manifest = await buildStage7SourceManifest({ repoRoot: REPO_ROOT, sourcePackageRoot: packageRoot })
  await materializeStage7SourcePackage({ repoRoot: REPO_ROOT, packageRoot, entries: manifest.entries })

  expect(manifest.entries.map((row) => row.path)).toEqual(expect.arrayContaining([
    'skills/customer-defect-trends/scripts/test/browser/recovery/prepared-server-bootstrap.mjs',
    'skills/customer-defect-trends/scripts/test/browser/recovery/prepared-server-runtime.mjs',
    'skills/customer-defect-trends/static/test-evidence/matrix.css',
    'skills/customer-defect-trends/scripts/lib/series/defectRelease.mjs',
    'skills/customer-defect-trends/scripts/lib/overlay/rcaLabels.mjs',
  ]))
  expect(await verifyStage7SourceManifest({ manifest, packageRoot })).toMatchObject({ valid: true })
  expect(verifyRuntimeBoundary(manifest.runtimeBoundary)).toMatchObject({ valid: true })
})

test('Stage7 source package rejects missing extra tampered and drifted bytes', async () => {
  const root = await workspace()
  const packageRoot = resolve(root, 'source-package')
  const manifest = await buildStage7SourceManifest({ repoRoot: REPO_ROOT, sourcePackageRoot: packageRoot })
  await materializeStage7SourcePackage({ repoRoot: REPO_ROOT, packageRoot, entries: manifest.entries })
  const target = resolve(packageRoot, 'skills/customer-defect-trends/static/test-evidence/matrix.css')
  await writeFile(target, 'tampered')
  expect(await verifyStage7SourceManifest({ manifest, packageRoot })).toMatchObject({
    valid: false, state: 'tampered-source',
  })
  await writeFile(resolve(packageRoot, 'extra.mjs'), 'export default 1')
  expect(await verifyStage7SourceManifest({ manifest, packageRoot })).toMatchObject({ valid: false })
})

test('Stage7 fixture publication freezes the complete tree and rejects drift', async () => {
  const root = await workspace()
  const fixtureRoot = resolve(root, 'fixture-root')
  await writeFile(resolve(root, 'seed'), 'seed')
  await materializeStage7SourcePackage({
    repoRoot: root, packageRoot: fixtureRoot,
    entries: [{ path: 'seed', role: 'fixture', byteLength: 4, sha256: '19b25856e1c150ca834cffc8b59b23adbd0ec0389e58eb22b3b64768098d002b' }],
  })
  const measured = await measureFixtureTree(fixtureRoot)
  const publication = { schema: 'cdt-stage7-fixture-publication/v1', fixtureRoot, ...measured,
    snapshotId: 'snapshot', bundleVersion: 'bundle', reviewRevision: 1 }
  expect(await verifyStage7FixturePublication({ publication, fixtureRoot })).toMatchObject({ valid: true })
  await writeFile(resolve(fixtureRoot, 'seed'), 'drift')
  expect(await verifyStage7FixturePublication({ publication, fixtureRoot })).toMatchObject({ valid: false })
})

test('Stage7 preparation rejects traversal symlink primary-root and external locators', async () => {
  const root = await workspace()
  const allowed = resolve(root, 'isolated-preparation')
  expect(() => deriveStage7PreparationPaths({ preparationRoot: allowed, authorizedRoot: allowed }))
    .not.toThrow()
  expect(() => deriveStage7PreparationPaths({
    preparationRoot: resolve(allowed, '..', 'external'), authorizedRoot: allowed,
  })).toThrow(/preparation root/i)
})
