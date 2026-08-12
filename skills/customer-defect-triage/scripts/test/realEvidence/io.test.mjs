import { access, chmod, lstat, mkdir, symlink, writeFile } from 'node:fs/promises'
import { mkdtempSync, realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { prepareDirectory, publish, safeE2Read, safeStage1Read } from '../../lib/realEvidence/io.mjs'

const root = () => realpathSync(mkdtempSync(join(tmpdir(), 'real-io-')))

describe('safe real evidence reads', () => {
  it('rejects symlinks, hard links, mutable files, and path substitution', async () => {
    const dir = root(); await mkdir(`${dir}/evidence`); await writeFile(`${dir}/target`, '{}\n', { mode: 0o400 }); await symlink(`${dir}/target`, `${dir}/evidence/link`)
    await expect(safeStage1Read(`${dir}/evidence/link`, { canonicalRoot: dir })).rejects.toThrow('REAL_E2_UNSAFE_ARTIFACT')
    await writeFile(`${dir}/evidence/mutable`, '{}\n', { mode: 0o600 }); await expect(safeStage1Read(`${dir}/evidence/mutable`, { canonicalRoot: dir })).rejects.toThrow('REAL_E2_UNSAFE_ARTIFACT')
    await writeFile(`${dir}/evidence/race`, '{}\n', { mode: 0o400 })
    let calls = 0
    await expect(safeStage1Read(`${dir}/evidence/race`, { canonicalRoot: dir, lstat: async (path) => {
      const stat = await import('node:fs/promises').then(({ lstat }) => lstat(path)); calls += 1
      if (calls > 1 && path.endsWith('/race')) Object.defineProperty(stat, 'ino', { value: stat.ino + 1 })
      return stat
    } })).rejects.toThrow('REAL_E2_PATH_RACE')
  })

  it('accepts sealed Stage 1 inputs but requires exact 0400 E2 capture modes', async () => {
    const dir = root(); const e2 = `${dir}/gates/stage-2/real/E2`
    await mkdir(e2, { recursive: true }); await writeFile(`${dir}/stage1.json`, '{}\n', { mode: 0o644 })
    await writeFile(`${e2}/artifact.json`, '{}\n', { mode: 0o644 })
    await expect(safeStage1Read(`${dir}/stage1.json`, { canonicalRoot: dir })).resolves.toBe('{}\n')
    await expect(safeE2Read(`${e2}/artifact.json`, { canonicalRoot: dir })).rejects.toThrow('REAL_E2_UNSAFE_ARTIFACT')
    await chmod(`${e2}/artifact.json`, 0o400)
    await expect(safeE2Read(`${e2}/artifact.json`, { canonicalRoot: dir })).resolves.toBe('{}\n')
  })

  it('validates existing ancestors before creating any missing directory', async () => {
    const dir = root(); const outside = root(); await symlink(outside, `${dir}/gates`)
    const create = vi.fn(mkdir)
    await expect(prepareDirectory({ canonicalRoot: dir, mkdir: create })).rejects.toThrow('REAL_E2_UNSAFE_DIRECTORY')
    expect(create).not.toHaveBeenCalled()
  })

  it('detects leaf substitution and cleans an owned file after postvalidation failure', async () => {
    const dir = root(); const e2 = await prepareDirectory({ canonicalRoot: dir }); const leaf = `${e2}/artifact.json`
    let leafChecks = 0
    await expect(publish(leaf, { value: 1 }, { canonicalRoot: dir, lstat: async (path) => {
      const stat = await lstat(path)
      if (path === leaf && ++leafChecks === 1) Object.defineProperty(stat, 'ino', { value: stat.ino + 1 })
      return stat
    } })).rejects.toThrow('REAL_E2_PATH_RACE')
    await expect(access(leaf)).rejects.toThrow()

    let rootChecks = 0
    await expect(publish(leaf, { value: 2 }, { canonicalRoot: dir, lstat: async (path) => {
      const stat = await lstat(path)
      if (path === dir && ++rootChecks > 1) Object.defineProperty(stat, 'ino', { value: stat.ino + 1 })
      return stat
    } })).rejects.toThrow('REAL_E2_PATH_RACE')
    await expect(access(leaf)).rejects.toThrow()
  })

  it('standalone publish creates one immutable, body-exact artifact', async () => {
    const dir = root(); const e2 = await prepareDirectory({ canonicalRoot: dir }); const leaf = `${e2}/artifact.json`
    await expect(publish(leaf, { value: 3 }, { canonicalRoot: dir })).resolves.toEqual({ value: 3 })
    expect((await lstat(leaf)).mode & 0o777).toBe(0o400)
    await expect(safeE2Read(leaf, { canonicalRoot: dir })).resolves.toBe('{\n  "value": 3\n}\n')
  })
})
