// Characterization test for the directory-hashing leaf extracted out of
// evalFixtures.mjs (batch-1 decomposition): listRelativeFiles/
// computeDirectoryHash/collectFixtureHashes are a distinct "hash a fixture
// directory tree" responsibility from evalFixtures.mjs's manifest read/
// validate/copy boundary. Pinned directly against the new module's own
// export surface — evalFixtures.test.mjs already covers these through the
// evalFixtures.mjs facade re-export, so this file exists to give the
// extraction its own independently-runnable RED-before-GREEN proof.
import { mkdir, writeFile, mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { listRelativeFiles, computeDirectoryHash, collectFixtureHashes } from '../../lib/fixtureGeneration/fixtureDirectoryHash.mjs'

const dirs = []
async function newTmp() {
  const d = await mkdtemp(join(tmpdir(), 'fixture-dir-hash-test-'))
  dirs.push(d)
  return d
}
afterEach(async () => {
  const { rm } = await import('node:fs/promises')
  await Promise.all(dirs.splice(0).map((d) => rm(d, { recursive: true, force: true })))
})

describe('listRelativeFiles', () => {
  it('lists nested files as sorted, forward-slashed relative paths', async () => {
    const dir = await newTmp()
    await mkdir(join(dir, 'a', 'b'), { recursive: true })
    await writeFile(join(dir, 'a', 'b', 'two.txt'), '2', 'utf8')
    await writeFile(join(dir, 'a', 'one.txt'), '1', 'utf8')
    expect(await listRelativeFiles(dir)).toEqual(['a/b/two.txt', 'a/one.txt'].sort((x, y) => x.localeCompare(y)))
  })

  it('returns an empty list for a non-existent directory', async () => {
    const dir = await newTmp()
    expect(await listRelativeFiles(join(dir, 'nope'))).toEqual([])
  })
})

describe('computeDirectoryHash', () => {
  it('is a hex sha256 that changes when file content changes', async () => {
    const dir = await newTmp()
    await writeFile(join(dir, 'x.txt'), 'v1', 'utf8')
    const h1 = await computeDirectoryHash(dir)
    expect(h1).toMatch(/^[0-9a-f]{64}$/)
    await writeFile(join(dir, 'x.txt'), 'v2', 'utf8')
    const h2 = await computeDirectoryHash(dir)
    expect(h2).not.toBe(h1)
  })

  it('excludes fixture_manifest.json by default', async () => {
    const dir = await newTmp()
    await writeFile(join(dir, 'x.txt'), 'v1', 'utf8')
    const before = await computeDirectoryHash(dir)
    await writeFile(join(dir, 'fixture_manifest.json'), '{"a":1}', 'utf8')
    const after = await computeDirectoryHash(dir)
    expect(after).toBe(before)
  })
})

describe('collectFixtureHashes', () => {
  it('hashes baseline and phase packs using relative fixture keys', async () => {
    const skillRoot = await newTmp()
    const featRoot = join(skillRoot, 'benchmarks', 'qa-plan-v2', 'fixtures', 'FEAT-1')
    await mkdir(join(featRoot, 'baseline'), { recursive: true })
    await mkdir(join(featRoot, 'phases', 'phase3'), { recursive: true })
    await writeFile(join(featRoot, 'baseline', 'task.json'), '{"feature_id":"FEAT-1"}', 'utf8')
    await writeFile(join(featRoot, 'phases', 'phase3', 'coverage.md'), '# Coverage', 'utf8')

    const hashes = await collectFixtureHashes(skillRoot)
    expect(Object.keys(hashes)).toEqual(['FEAT-1/baseline', 'FEAT-1/phases/phase3'])
    expect(hashes['FEAT-1/baseline']).toMatch(/^[0-9a-f]{64}$/)
  })
})
