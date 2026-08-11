import { execFile as callback } from 'node:child_process'
import { mkdtemp, mkdir, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { afterEach, describe, expect, it } from 'vitest'
import { readPinnedGitTree } from '../../lib/frozenEvidence/capture/pinnedGitTree.mjs'

const execFile = promisify(callback)
const roots = []

const repository = async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'qpo-pinned-tree-'))); roots.push(root)
  await mkdir(join(root, 'knowledge'), { recursive: true })
  await writeFile(join(root, 'knowledge', 'article.md'), 'committed knowledge')
  await execFile('git', ['-C', root, 'init'])
  await execFile('git', ['-C', root, 'config', 'user.email', 'test@example.com'])
  await execFile('git', ['-C', root, 'config', 'user.name', 'Test'])
  await execFile('git', ['-C', root, 'add', '.'])
  await execFile('git', ['-C', root, 'commit', '-m', 'knowledge'])
  const { stdout } = await execFile('git', ['-C', root, 'rev-parse', 'HEAD'])
  return { root, commit: stdout.trim() }
}

afterEach(async () => Promise.all(roots.splice(0).map(root => rm(root, { recursive: true, force: true }))))

describe('pinned Git knowledge reader', () => {
  it('returns committed blob bytes even when the worktree copy changes', async () => {
    const fixture = await repository()
    await writeFile(join(fixture.root, 'knowledge', 'article.md'), 'mutable foreign bytes')

    const entries = await readPinnedGitTree({ repositoryRoot: fixture.root, commit: fixture.commit, path: 'knowledge' })

    expect(entries).toEqual([{ path: 'knowledge/article.md', mode: '100644', bytes: Buffer.from('committed knowledge') }])
  })

  it('rejects a symlink recorded in the pinned knowledge tree', async () => {
    const fixture = await repository()
    await symlink('article.md', join(fixture.root, 'knowledge', 'linked.md'))
    await execFile('git', ['-C', fixture.root, 'add', 'knowledge/linked.md'])
    await execFile('git', ['-C', fixture.root, 'commit', '-m', 'linked knowledge'])
    const { stdout } = await execFile('git', ['-C', fixture.root, 'rev-parse', 'HEAD'])

    await expect(readPinnedGitTree({ repositoryRoot: fixture.root, commit: stdout.trim(), path: 'knowledge' })).rejects.toThrow(/symlink|regular blob/i)
  })
})
