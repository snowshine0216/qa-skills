import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, utimesSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import * as atomic from '../../evidence/atomic.mjs'
const temp = () => mkdtempSync(join(realpathSync(tmpdir()), 'q4-async-lock-'))
test('async store lock stays owned across await and releases on success or rejection', async () => {
  const root = temp()
  try {
    const result = await atomic.withStoreLockAsync(root, async () => {
      await Promise.resolve()
      expect(() => atomic.withStoreLock(root, () => {} , { warn: () => {} })).toThrow('STORE_BUSY')
      return 'completed'
    })
    expect(result).toBe('completed')
    expect(existsSync(join(root, '.writer-lock'))).toBe(false)
    await expect(atomic.withStoreLockAsync(root, async () => { await Promise.resolve(); throw new Error('operation-failed') })).rejects.toThrow('operation-failed')
    expect(existsSync(join(root, '.writer-lock'))).toBe(false)
  } finally { rmSync(root, { recursive: true, force: true }) }
})
test('async lock uses conservative unknown-owner expiry and preserves a replacement token', async () => {
  const root = temp(), lock = join(root, '.writer-lock')
  try {
    mkdirSync(lock)
    await expect(atomic.withStoreLockAsync(root, async () => {}, { warn: () => {} })).rejects.toThrow('STORE_BUSY')
    const old = new Date(Date.now() - 11 * 60 * 1000)
    utimesSync(lock, old, old)
    await atomic.withStoreLockAsync(root, async () => {
      await Promise.resolve()
      const path = join(lock, 'owner.json'), owner = JSON.parse(readFileSync(path))
      writeFileSync(path, JSON.stringify({ ...owner, token: 'replacement-writer' }))
    }, { warn: () => {} })
    expect(JSON.parse(readFileSync(join(lock, 'owner.json'))).token).toBe('replacement-writer')
  } finally { rmSync(root, { recursive: true, force: true }) }
})
