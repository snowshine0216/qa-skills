import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createNotificationSettingsStore } from '../../../lib/notification/reminder/settingsStore.mjs'

const roots = []
const root = async () => {
  const path = await mkdtemp(join(tmpdir(), 'notification-settings-'))
  roots.push(path)
  return path
}

afterEach(async () => Promise.all(roots.splice(0).map((path) => rm(path, { recursive: true, force: true }))))

describe('notification settings persistence', () => {
  it('defaults absent queues on, preserves sibling values, and rejects stale revisions', async () => {
    const outputDir = await root()
    const store = createNotificationSettingsStore({ outputDir })
    expect(await store.read()).toMatchObject({ revision: 0, noProgressEnabled: true, humanReviewEnabled: true })
    const saved = await store.update({ expectedRevision: 0, noProgressEnabled: false })
    expect(saved).toMatchObject({ revision: 1, noProgressEnabled: false, humanReviewEnabled: true })
    expect(await store.read()).toEqual(saved)
    expect(await store.update({ expectedRevision: 0, noProgressEnabled: true })).toMatchObject({
      conflict: true, current: saved,
    })
  })

  it('fails closed when a saved document is corrupt', async () => {
    const outputDir = await root()
    const file = join(outputDir, 'runtime', 'notification-settings', 'v1.json')
    await mkdir(join(outputDir, 'runtime', 'notification-settings'), { recursive: true })
    await writeFile(file, '{broken')
    await expect(createNotificationSettingsStore({ outputDir }).read()).rejects.toThrow('notification_settings_unavailable')
  })

  it('serializes two service clients against the on-disk revision', async () => {
    const outputDir = await root()
    const first = createNotificationSettingsStore({ outputDir })
    const second = createNotificationSettingsStore({ outputDir })
    const results = await Promise.all([
      first.update({ expectedRevision: 0, noProgressEnabled: false }),
      second.update({ expectedRevision: 0, noProgressEnabled: true }),
    ])
    expect(results.filter((value) => value.conflict)).toHaveLength(1)
    expect((await first.read()).revision).toBe(1)
  })
})

it('upgrades legacy false values additively and preserves sibling timing through independent updates', async () => {
  const outputDir = await root()
  const path = join(outputDir, 'runtime/notification-settings')
  await mkdir(path, { recursive: true })
  await writeFile(join(path, 'v1.json'), JSON.stringify({
    schemaVersion: 'customer-defect-triage/notification-settings/v1', revision: 7,
    noProgressEnabled: false, humanReviewEnabled: false,
  }))
  const store = createNotificationSettingsStore({ outputDir, now: () => '2026-11-09T03:00:00.000Z' })
  const first = await store.update({ expectedRevision: 7, noProgressEnabled: true })
  expect(first).toMatchObject({ humanReviewEnabled: false, notBefore: { noProgressEnabled: '2026-11-23T01:00:00.000Z' } })
  const next = await store.update({ expectedRevision: 8, humanReviewEnabled: true })
  expect(next.notBefore).toEqual({ noProgressEnabled: '2026-11-23T01:00:00.000Z', humanReviewEnabled: '2026-11-23T01:00:00.000Z' })
  expect((await store.update({ expectedRevision: 9, noProgressEnabled: true })).notBefore).toEqual(next.notBefore)
})

it('keeps the last saved OFF state when atomic persistence fails', async () => {
  const outputDir = await root()
  await createNotificationSettingsStore({ outputDir }).update({ expectedRevision: 0, noProgressEnabled: false })
  const store = createNotificationSettingsStore({ outputDir, io: { rename: async () => { throw new Error('disk unavailable') } } })
  await expect(store.update({ expectedRevision: 1, noProgressEnabled: true })).rejects.toThrow('disk unavailable')
  expect(await createNotificationSettingsStore({ outputDir }).read()).toMatchObject({ revision: 1, noProgressEnabled: false })
})
