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
  it('requires a live opaque capability before abandoning only owned reservation contents', async () => {
    const store = await createSyncRunStore(freshRoot())
    const owned = await store.reserve('sync-release-20260804T000000123Z-88888881')
    await expect(store.reserve(owned.runId)).rejects.toMatchObject({ code: 'EEXIST' })
    await expect(store.abandonReservation({ ...owned, runDir: join(owned.runDir, 'other') })).rejects.toThrow('Invalid sync reservation path')
    expect(await store.abandonReservation({ ...owned, token: 'forged-capability' })).toBe(false)
    expect(existsSync(owned.runDir)).toBe(true)

    rmSync(owned.runDir, { recursive: true, force: true })
    const replacement = await store.reserve(owned.runId)
    expect(await store.abandonReservation(owned)).toBe(false)
    expect(existsSync(replacement.runDir)).toBe(true)
    expect(await store.abandonReservation(replacement)).toBe(true)

    const temporary = await store.reserve('sync-release-20260804T000000123Z-88888882')
    writeFileSync(join(temporary.runDir, `run.json.${process.pid}.tmp`), 'partial')
    expect(await store.abandonReservation(temporary)).toBe(true)

    const published = await store.reserve('sync-release-20260804T000000123Z-88888883')
    await store.save({ run_id: published.runId, created_at: '2026-08-04T00:00:00.000Z', updated_at: '2026-08-04T00:00:00.000Z' })
    expect(existsSync(join(published.runDir, '.reservation.json'))).toBe(false)
    expect(await store.abandonReservation(published)).toBe(false)

    const corrupt = await store.reserve('sync-release-20260804T000000123Z-88888884')
    writeFileSync(join(corrupt.runDir, 'run.json'), '{"schema_version":')
    expect(await store.abandonReservation(corrupt)).toBe(false)
    expect(existsSync(join(corrupt.runDir, 'run.json'))).toBe(true)

    const unexpected = await store.reserve('sync-release-20260804T000000123Z-88888885')
    writeFileSync(join(unexpected.runDir, 'unexpected.txt'), 'preserve')
    expect(await store.abandonReservation(unexpected)).toBe(false)
    expect(existsSync(join(unexpected.runDir, 'unexpected.txt'))).toBe(true)
  })
})
