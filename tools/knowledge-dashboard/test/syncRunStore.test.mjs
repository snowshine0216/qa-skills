import { afterEach, describe, expect, it } from 'vitest'
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createSyncRunStore } from '../lib/syncRunStore.mjs'

const roots = []
const freshRoot = () => {
  const root = mkdtempSync(join(tmpdir(), 'sync-run-store-'))
  roots.push(root)
  return root
}
afterEach(() => roots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true })))

describe('sync run store reservations', () => {
  it('abandons only its exact empty reservation and preserves a corrupt run file', async () => {
    const store = await createSyncRunStore(freshRoot())
    const empty = await store.reserve('sync-release-20260804T000000123Z-88888881')
    await expect(store.abandonReservation({ ...empty, runDir: join(empty.runDir, 'other') })).rejects.toThrow('Invalid sync reservation path')
    expect(await store.abandonReservation(empty)).toBe(true)
    expect(existsSync(empty.runDir)).toBe(false)

    const corrupt = await store.reserve('sync-release-20260804T000000123Z-88888882')
    writeFileSync(join(corrupt.runDir, 'run.json'), '{"schema_version":')
    expect(await store.abandonReservation(corrupt)).toBe(false)
    expect(existsSync(join(corrupt.runDir, 'run.json'))).toBe(true)
  })
})
