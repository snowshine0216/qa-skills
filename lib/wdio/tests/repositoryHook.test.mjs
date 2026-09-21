import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  checkRepositoryHook,
  installRepositoryHook,
} from '../repositoryHook.mjs'

const INSTALLER = 'tests/wdio/scripts/spec-architecture/installHook.mjs'

describe('repositoryHook adapter', () => {
  let root

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'repository-hook-'))
    mkdirSync(dirname(join(root, INSTALLER)), { recursive: true })
    writeFileSync(join(root, INSTALLER), '// fixture\n')
  })

  afterEach(() => rmSync(root, { recursive: true, force: true }))

  it('returns the target installer status for check and install', () => {
    const calls = []
    const spawnSyncFn = (_bin, argv) => {
      calls.push(argv)
      return {
        status: 0,
        stdout: JSON.stringify({
          ok: true,
          status: 'installed',
          hook: '/repo/.git/hooks/pre-commit',
          backup: '/repo/.git/hooks/pre-commit.wdio-spec-architecture-backup',
        }),
        stderr: '',
      }
    }
    expect(checkRepositoryHook({ worktreePath: root, spawnSyncFn })).toMatchObject({
      ok: true, status: 'installed', errors: [],
    })
    expect(installRepositoryHook({ worktreePath: root, spawnSyncFn })).toMatchObject({
      ok: true, status: 'installed', errors: [],
    })
    expect(calls.map((argv) => argv.at(-1))).toEqual(['--check', '--install'])
  })

  it('fails clearly when the repository-owned installer is missing', () => {
    rmSync(join(root, INSTALLER))
    const result = checkRepositoryHook({ worktreePath: root })
    expect(result.ok).toBe(false)
    expect(result.errors.join('\n')).toMatch(/hook installer is missing/)
  })

  it('fails malformed output and nonzero status', () => {
    const malformed = checkRepositoryHook({
      worktreePath: root,
      spawnSyncFn: () => ({ status: 0, stdout: 'not json', stderr: '' }),
    })
    expect(malformed.ok).toBe(false)
    expect(malformed.errors.join('\n')).toMatch(/stdout is not JSON/)

    const missing = checkRepositoryHook({
      worktreePath: root,
      spawnSyncFn: () => ({
        status: 3,
        stdout: JSON.stringify({
          ok: false,
          status: 'missing',
          hook: '/repo/.git/hooks/pre-commit',
          backup: '/repo/.git/hooks/pre-commit.wdio-spec-architecture-backup',
        }),
        stderr: '',
      }),
    })
    expect(missing.ok).toBe(false)
    expect(missing.status).toBe('missing')
    expect(missing.errors.join('\n')).toMatch(/hook status missing/)
  })
})
