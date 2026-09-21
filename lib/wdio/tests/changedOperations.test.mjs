import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { SMALL_BINARY_TIMEOUT_MS } from '../../../test-support/childTimeouts.mjs'
import { operationAuthorizationErrors, readChangedOperations } from '../changedOperations.mjs'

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

function repository() {
  const root = mkdtempSync(join(tmpdir(), 'wdio-operations-'))
  roots.push(root)
  git(root, ['init', '-q'])
  git(root, ['config', 'user.email', 'qa@example.test'])
  git(root, ['config', 'user.name', 'QA'])
  write(root, 'tests/wdio/specs/modify.spec.js', 'before\n')
  write(root, 'tests/wdio/pageObjects/Delete.js', 'delete me\n')
  git(root, ['add', '.'])
  git(root, ['commit', '-qm', 'base'])
  return { root, base: git(root, ['rev-parse', 'HEAD']) }
}

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

describe('readChangedOperations', () => {
  it('returns exact create modify and delete operations', () => {
    const { root, base } = repository()
    write(root, 'tests/wdio/specs/modify.spec.js', 'after\n')
    rmSync(join(root, 'tests/wdio/pageObjects/Delete.js'))
    write(root, 'tests/wdio/pageObjects/Create.js', 'created\n')

    expect(readChangedOperations({ worktreePath: root, baseRef: base })).toEqual({
      ok: true,
      errors: [],
      changes: [
        { path: 'tests/wdio/pageObjects/Create.js', action: 'create' },
        { path: 'tests/wdio/pageObjects/Delete.js', action: 'delete' },
        { path: 'tests/wdio/specs/modify.spec.js', action: 'modify' },
      ],
    })
  })

  it('rejects actual operations that differ from the contract', () => {
    const contract = {
      spec_paths: ['tests/wdio/specs/modify.spec.js'],
      config_path: '',
      declared_changes: [{ path: 'tests/wdio/pageObjects/Delete.js', action: 'modify' }],
    }
    expect(
      operationAuthorizationErrors(
        [
          { path: 'tests/wdio/pageObjects/Delete.js', action: 'delete' },
          { path: 'tests/wdio/specs/modify.spec.js', action: 'modify' },
        ],
        contract,
      ),
    ).toEqual([
      'changed path tests/wdio/pageObjects/Delete.js operation delete does not match approved modify',
    ])
  })

  it('reads committed HEAD even when the hook restores worktree bytes', { timeout: 45_000 }, () => {
    const { root, base } = repository()
    const owner = 'tests/wdio/pageObjects/Delete.js'
    write(root, owner, 'hook injection\n')
    git(root, ['add', owner])
    git(root, ['commit', '-qm', 'hook injection'])
    write(root, owner, 'delete me\n')

    expect(readChangedOperations({
      worktreePath: root,
      baseRef: base,
    }).changes).toEqual([])
    expect(readChangedOperations({
      worktreePath: root,
      baseRef: base,
      headRef: 'HEAD',
    }).changes).toEqual([{ path: owner, action: 'modify' }])
  })
})
