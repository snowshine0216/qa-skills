import { describe, expect, it } from 'vitest'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { atomicWriteJson } from '../../lib/confluence-sync/writeCoordinator.mjs'

describe('atomicWriteJson', () => {
  it('keeps the previous good file when final rename fails', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sync-atomic-'))
    const target = join(dir, 'manifest.json')
    writeFileSync(target, '{"old":true}\n')

    await expect(atomicWriteJson(target, { next: true }, {
      renameImpl: async () => { throw new Error('injected rename failure') },
    })).rejects.toThrow('injected rename failure')
    expect(readFileSync(target, 'utf8')).toBe('{"old":true}\n')
    rmSync(dir, { recursive: true, force: true })
  })

  it('writes stable sorted object keys', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sync-atomic-'))
    const target = join(dir, 'manifest.json')
    await atomicWriteJson(target, { z: 1, a: { y: 2, b: 3 } })
    expect(readFileSync(target, 'utf8')).toBe('{\n  "a": {\n    "b": 3,\n    "y": 2\n  },\n  "z": 1\n}\n')
    rmSync(dir, { recursive: true, force: true })
  })
})
