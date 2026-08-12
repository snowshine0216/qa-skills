import { chmod, mkdir, symlink, writeFile } from 'node:fs/promises'
import { mkdtempSync, realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { safeRead } from '../../lib/realEvidence/io.mjs'

const root = () => realpathSync(mkdtempSync(join(tmpdir(), 'real-io-')))

describe('safe real evidence reads', () => {
  it('rejects symlinks, hard links, mutable files, and path substitution', async () => {
    const dir = root(); await mkdir(`${dir}/evidence`); await writeFile(`${dir}/target`, '{}\n', { mode: 0o400 }); await symlink(`${dir}/target`, `${dir}/evidence/link`)
    await expect(safeRead(`${dir}/evidence/link`, { canonicalRoot: dir })).rejects.toThrow('REAL_E2_UNSAFE_ARTIFACT')
    await writeFile(`${dir}/evidence/mutable`, '{}\n', { mode: 0o600 }); await expect(safeRead(`${dir}/evidence/mutable`, { canonicalRoot: dir })).rejects.toThrow('REAL_E2_UNSAFE_ARTIFACT')
    await writeFile(`${dir}/evidence/race`, '{}\n', { mode: 0o400 })
    let calls = 0
    await expect(safeRead(`${dir}/evidence/race`, { canonicalRoot: dir, lstat: async (path) => {
      const stat = await import('node:fs/promises').then(({ lstat }) => lstat(path)); calls += 1
      if (calls > 1 && path.endsWith('/race')) Object.defineProperty(stat, 'ino', { value: stat.ino + 1 })
      return stat
    } })).rejects.toThrow('REAL_E2_PATH_RACE')
  })
})
