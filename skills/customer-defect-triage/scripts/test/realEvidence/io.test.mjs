import { access, chmod, lstat, mkdir, open, symlink, writeFile } from 'node:fs/promises'
import { mkdtempSync, realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { prepareDirectory, publish, safeDurableRead, safeE2Read, safeStage1Read } from '../../lib/realEvidence/io.mjs'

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
    const dir = root(); const e2 = `${dir}/gates/stage-2/attempts/v2/real/E2`
    await mkdir(e2, { recursive: true }); await writeFile(`${dir}/stage1.json`, '{}\n', { mode: 0o644 })
    await writeFile(`${e2}/artifact.json`, '{}\n', { mode: 0o644 })
    await expect(safeStage1Read(`${dir}/stage1.json`, { canonicalRoot: dir })).resolves.toBe('{}\n')
    await expect(safeE2Read(`${e2}/artifact.json`, { canonicalRoot: dir })).rejects.toThrow('REAL_E2_UNSAFE_ARTIFACT')
    await chmod(`${e2}/artifact.json`, 0o400)
    await expect(safeE2Read(`${e2}/artifact.json`, { canonicalRoot: dir })).resolves.toBe('{}\n')
  })
})

describe('safe real evidence reads', () => {
  it('rejects a same-inode content rewrite whose restored identity differs only by descriptor ctime', async () => {
    const dir = root(), path = `${dir}/durable.json`
    await writeFile(path, '{}\n', { mode: 0o400 })
    const racedOpen = async (...args) => {
      const handle = await open(...args); let opened
      return {
        stat: async () => {
          const current = await handle.stat()
          if (!opened) { opened = current; return current }
          const drifted = Object.create(current)
          for (const [key, value] of Object.entries({ mode: opened.mode, gid: opened.gid, size: opened.size,
            mtimeMs: opened.mtimeMs, ctimeMs: opened.ctimeMs + 1 })) Object.defineProperty(drifted, key, { value })
          return drifted
        },
        readFile: async (...readArgs) => {
          const bytes = await handle.readFile(...readArgs)
          await chmod(path, 0o600); await writeFile(path, '[]\n'); await chmod(path, 0o400)
          return bytes
        },
        close: () => handle.close(),
      }
    }
    await expect(safeDurableRead(path, { canonicalRoot: dir, open: racedOpen })).rejects.toThrow('REAL_E2_PATH_RACE')
  })

  it('validates existing ancestors before creating any missing directory', async () => {
    const dir = root(); const outside = root(); await symlink(outside, `${dir}/gates`)
    await expect(prepareDirectory({ canonicalRoot: dir })).rejects.toThrow('REAL_E2_UNSAFE_DIRECTORY')
    await expect(access(`${outside}/stage-2`)).rejects.toThrow()
  })

  it('holds the parent descriptor across a pathname swap and cleans the held leaf', async () => {
    const dir = root(); const e2 = await prepareDirectory({ canonicalRoot: dir }); const leaf = `${e2}/artifact.json`
    await expect(publish(leaf, { value: 1 }, { canonicalRoot: dir, testFault: 'parent_swap' })).rejects.toThrow('REAL_E2_PATH_RACE')
    await expect(access(leaf)).rejects.toThrow()
    await expect(access(`${e2}.held/artifact.json`)).rejects.toThrow()
  })
})

describe('safe real evidence reads', () => {
  it('rejects a canonical-root rename and cleans the leaf through the held root', async () => {
    const dir = root(); const e2 = await prepareDirectory({ canonicalRoot: dir }); const leaf = `${e2}/artifact.json`
    await expect(publish(leaf, { value: 4 }, { canonicalRoot: dir, testFault: 'root_swap' })).rejects.toThrow('REAL_E2_PATH_RACE')
    await expect(access(leaf)).rejects.toThrow()
    await expect(access(`${dir}.held/gates/stage-2/attempts/v2/real/E2/artifact.json`)).rejects.toThrow()
  })

  it('cleans an fd-relative leaf if the first post-open identity read fails', async () => {
    const dir = root(); const e2 = await prepareDirectory({ canonicalRoot: dir }); const leaf = `${e2}/artifact.json`
    await expect(publish(leaf, { value: 2 }, { canonicalRoot: dir, testFault: 'post_open_pre_identity' }))
      .rejects.toThrow('REAL_E2_TEST_POST_OPEN_FAILURE')
    await expect(access(leaf)).rejects.toThrow()
  })

  it('standalone publish creates one immutable, body-exact artifact', async () => {
    const dir = root(); const e2 = await prepareDirectory({ canonicalRoot: dir }); const leaf = `${e2}/artifact.json`
    await expect(publish(leaf, { value: 3 }, { canonicalRoot: dir })).resolves.toEqual({ value: 3 })
    expect((await lstat(leaf)).mode & 0o777).toBe(0o400)
    await expect(safeE2Read(leaf, { canonicalRoot: dir })).resolves.toBe('{\n  "value": 3\n}\n')
  })
})
