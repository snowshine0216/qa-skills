import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it } from 'vitest'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { foreignGit, foreignRepository } from './fixtures/foreignGit.mjs'
import { treeContents } from './fixtures/installer.mjs'

const roots = []
afterEach(() => roots.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true })))

it.each(['directory/worktree', 'index', 'common/objects/config'])(
  'initializes only the intended fixture under inherited Git %s routing', { timeout: 97000 }, (kind) => {
    const root = mkdtempSync(join(tmpdir(), 'cdt-fixture-git-env-'))
    roots.push(root)
    const foreign = join(root, 'foreign owner repository')
    const before = foreignRepository(foreign)
    const target = join(root, 'intended fixture with spaces')
    mkdirSync(target)
    writeFileSync(join(target, 'intended.txt'), 'intended fixture content\n')
    const hooks = join(root, 'caller-hooks')
    const hookMarker = join(root, 'caller-hook-ran')
    mkdirSync(hooks)
    writeFileSync(join(hooks, 'pre-commit'), '#!/bin/sh\nprintf ran > "$CDT_HOOK_MARKER"\n')
    chmodSync(join(hooks, 'pre-commit'), 0o755)
    const extra = kind === 'directory/worktree' ? before.routing : kind === 'index'
      ? { GIT_INDEX_FILE: join(foreign, '.git/index') }
      : { GIT_COMMON_DIR: join(foreign, '.git'), GIT_OBJECT_DIRECTORY: join(foreign, '.git/objects'),
        GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'core.worktree', GIT_CONFIG_VALUE_0: foreign }
    const subject = new URL('./fixtures/gitCheckout.mjs', import.meta.url).href
    const result = spawnSync(process.execPath, ['--input-type=module', '-e',
      'const { initializeGit } = await import(process.argv[1]); console.log(initializeGit(process.argv[2]))',
      subject, target], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS, env: { ...process.env, ...extra,
        GIT_CONFIG_PARAMETERS: `'core.hooksPath=${hooks}'`, CDT_HOOK_MARKER: hookMarker,
        GIT_AUTHOR_NAME: 'Caller Author', GIT_COMMITTER_NAME: 'Caller Committer' } })

    expect(treeContents(foreign), 'foreign HEAD, index and worktree must be byte-for-byte unchanged').toEqual(before.snapshot)
    expect(result.status, result.stderr).toBe(0)
    expect(result.stdout.trim()).toBe(foreignGit(target, 'rev-parse', 'HEAD'))
    expect(foreignGit(target, 'ls-tree', '--name-only', 'HEAD').split('\n')).toEqual(['fixture-revision.txt', 'intended.txt'])
    expect(foreignGit(target, 'status', '--porcelain')).toBe('')
    expect(foreignGit(target, 'log', '-1', '--format=%an|%cn')).toBe('Deployment Fixture|Deployment Fixture')
    expect(existsSync(hookMarker)).toBe(false)
    expect(readFileSync(join(target, 'intended.txt'), 'utf8')).toBe('intended fixture content\n')
  },
)
