import { symlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { afterEach, describe, expect, test } from 'vitest'
import { createRepository, findPath, runGit, writeRepoFile } from './fixtures.mjs'

const cleanups = []
const loadInventory = () => import('../../scripts/lib/git/inventory.mjs')

afterEach(async () => Promise.all(cleanups.splice(0).map(cleanup => cleanup())))

const fixture = async () => {
  const repository = await createRepository()
  cleanups.push(repository.cleanup)
  return repository
}

describe('collectInventory', () => {
  test('records a staged foreign file with exact porcelain and blob identity', async () => {
    const repository = await fixture()
    await writeRepoFile(repository.root, 'foreign.txt', 'foreign staged\n')
    await repository.git('add', '--', 'foreign.txt')

    const { collectInventory } = await loadInventory()
    const inventory = await collectInventory({ git: runGit, root: repository.root })
    const staged = findPath(inventory.index, 'foreign.txt')

    expect(staged).toEqual({
      path: 'foreign.txt',
      status: 'A ',
      oldBlob: null,
      newBlob: 'd47fb44f98167845d48e040bcaebc36ec8d7ce52',
    })
  })

  test('records untracked evidence without putting it in the index', async () => {
    const repository = await fixture()
    await writeRepoFile(repository.root, 'evidence/result.txt', 'untracked evidence\n')

    const { collectInventory } = await loadInventory()
    const inventory = await collectInventory({ git: runGit, root: repository.root })

    expect(findPath(inventory.untracked, 'evidence/result.txt')).toEqual({
      path: 'evidence/result.txt',
      status: '??',
      blob: 'e73dda1befff7ecaac5e86f8c07c541ee5e16549',
      mode: '100644',
      type: 'file',
      externalSymlink: false,
      followed: false,
    })
    expect(findPath(inventory.index, 'evidence/result.txt')).toBeUndefined()
  })

  test('reports a stage branch that is already merged into HEAD', async () => {
    const repository = await fixture()
    await repository.git('switch', '-c', 'codex/cdt-recovery-s0')
    await writeRepoFile(repository.root, 'stage.txt', 'stage\n')
    await repository.git('add', '--', 'stage.txt')
    await repository.git('commit', '-m', 'stage')
    const { stdout: stageTip } = await repository.git('rev-parse', 'HEAD')
    await repository.git('switch', 'main')
    await repository.git('merge', '--ff-only', 'codex/cdt-recovery-s0')

    const { collectInventory } = await loadInventory()
    const inventory = await collectInventory({ git: runGit, root: repository.root })

    expect(inventory.branches).toContainEqual({
      name: 'codex/cdt-recovery-s0',
      tip: stageTip.trim(),
      mergedIntoHead: true,
    })
  })

  test('does not report a divergent stage branch as merged into HEAD', async () => {
    const repository = await fixture()
    await repository.git('switch', '-c', 'codex/cdt-recovery-s1')
    await writeRepoFile(repository.root, 'future-stage.txt', 'not merged\n')
    await repository.git('add', '--', 'future-stage.txt')
    await repository.git('commit', '-m', 'future stage')
    const { stdout: stageTip } = await repository.git('rev-parse', 'HEAD')
    await repository.git('switch', 'main')

    const { collectInventory } = await loadInventory()
    const inventory = await collectInventory({ git: runGit, root: repository.root })

    expect(inventory.branches).toContainEqual({
      name: 'codex/cdt-recovery-s1',
      tip: stageTip.trim(),
      mergedIntoHead: false,
    })
  })

  test('hashes an external symlink itself and never follows its target', async () => {
    const repository = await fixture()
    const outside = join(repository.fixtureRoot, 'outside-secret.txt')
    await writeFile(outside, 'secret outside\n')
    await symlink('../outside-secret.txt', join(repository.root, 'capture-link'))

    const { collectInventory } = await loadInventory()
    const inventory = await collectInventory({ git: runGit, root: repository.root })

    expect(findPath(inventory.untracked, 'capture-link')).toEqual({
      path: 'capture-link',
      status: '??',
      blob: '89f9dc8998e232899a39a0a1a4cf202633b8cb39',
      mode: '120000',
      type: 'symlink',
      externalSymlink: true,
      followed: false,
    })
  })

  test('preserves every index stage for an unresolved UU conflict', async () => {
    const repository = await fixture()
    await repository.git('switch', '-c', 'conflict-side')
    await writeRepoFile(repository.root, 'owned.txt', 'side\n')
    await repository.git('commit', '-am', 'side')
    await repository.git('switch', 'main')
    await writeRepoFile(repository.root, 'owned.txt', 'main\n')
    await repository.git('commit', '-am', 'main')
    await repository.git('merge', '--no-edit', 'conflict-side').catch(() => undefined)

    const { collectInventory } = await loadInventory()
    const inventory = await collectInventory({ git: runGit, root: repository.root })

    expect(findPath(inventory.index, 'owned.txt')).toEqual({
      path: 'owned.txt',
      status: 'UU',
      stages: [
        { stage: 1, mode: '100644', blob: 'df967b96a579e45a18b8251732d16804b2e56a55' },
        { stage: 2, mode: '100644', blob: 'ba2906d0666cf726c7eaadd2cd3db615dedfdf3a' },
        { stage: 3, mode: '100644', blob: '2299c37978265a95cbe835a4b0f0bbf15aad5549' },
      ],
    })
  })

  test('preserves staged rename source, destination, and true old blob', async () => {
    const repository = await fixture()
    await repository.git('mv', 'owned.txt', 'renamed.txt')

    const { collectInventory } = await loadInventory()
    const inventory = await collectInventory({ git: runGit, root: repository.root })

    expect(findPath(inventory.index, 'renamed.txt')).toEqual({
      path: 'renamed.txt',
      originalPath: 'owned.txt',
      status: 'R ',
      oldBlob: 'df967b96a579e45a18b8251732d16804b2e56a55',
      newBlob: 'df967b96a579e45a18b8251732d16804b2e56a55',
    })
  })
})
