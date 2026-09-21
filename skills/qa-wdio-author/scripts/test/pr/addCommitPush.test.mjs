import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { SMALL_BINARY_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { commitDeclaredChanges } from '../../lib/pr/addCommitPush.mjs'

const roots = []
const git = (cwd, args) =>
  execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    timeout: SMALL_BINARY_TIMEOUT_MS,
  }).trim()
const write = (root, path, text) => {
  const full = join(root, path)
  mkdirSync(dirname(full), { recursive: true })
  writeFileSync(full, text)
}

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

describe('commitDeclaredChanges', () => {
  it('stages a declared deletion and safely resumes after it is committed', { timeout: 45_000 }, () => {
    const root = mkdtempSync(join(tmpdir(), 'wdio-delete-commit-'))
    roots.push(root)
    git(root, ['init', '-q'])
    git(root, ['config', 'user.email', 'qa@example.test'])
    git(root, ['config', 'user.name', 'QA'])
    const deleted = 'tests/wdio/pageObjects/Deleted.js'
    write(root, deleted, 'delete me\n')
    git(root, ['add', '.'])
    git(root, ['commit', '-qm', 'base'])
    rmSync(join(root, deleted))
    const contract = {
      spec_paths: [],
      config_path: '',
      declared_changes: [{ path: deleted, action: 'delete' }],
    }
    const identity = { title: 'delete owner' }

    commitDeclaredChanges({}, root, identity, contract)
    const deletionHead = git(root, ['rev-parse', 'HEAD'])
    expect(git(root, ['show', '--name-status', '--format=', 'HEAD'])).toContain(`D\t${deleted}`)
    expect(() => commitDeclaredChanges({}, root, identity, contract)).not.toThrow()
    expect(git(root, ['rev-parse', 'HEAD'])).toBe(deletionHead)
  })
})
