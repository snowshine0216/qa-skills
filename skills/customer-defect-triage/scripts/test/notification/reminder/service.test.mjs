import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { processNoProgressReminder } from '../../../lib/notification/reminder/service.mjs'
import { createNotificationSettingsStore } from '../../../lib/notification/reminder/settingsStore.mjs'

const roots = []
const output = async () => {
  const path = await mkdtemp(join(tmpdir(), 'no-progress-reminder-'))
  roots.push(path)
  return path
}
const NOW = '2026-11-09T01:00:00.000Z'
const projection = { rows: [], generatedAt: NOW, revision: 'hour-1',
  health: { status: 'ok', freshness: NOW } }

afterEach(async () => {
  vi.useRealTimers()
  await Promise.all(roots.splice(0).map((path) => rm(path, { recursive: true, force: true })))
})

it('sends one explicit zero-count card and retains confirmed delivery across repeated refreshes', async () => {
  const outputDir = await output()
  const posted = []
  const clients = { postAdaptiveCard: async (_url, body, actions, mentions) => posted.push({ body, actions, mentions }) }
  const input = { outputDir, projection, now: NOW, clients,
    env: { TEAMS_WEBHOOK_URL: 'https://teams.invalid/webhook' },
    operationalBaseUrl: 'https://triage.example.test/' }
  expect(await processNoProgressReminder(input)).toMatchObject({ status: 'delivered' })
  expect(await processNoProgressReminder(input)).toMatchObject({ status: 'delivered' })
  expect(posted).toHaveLength(1)
  expect(JSON.stringify(posted[0])).toContain('0 issues')
  expect(posted[0].mentions).toEqual([])
})

it('defers retained or partial projections and suppresses corrupt saved settings', async () => {
  const outputDir = await output()
  const input = { outputDir, projection, now: NOW,
    clients: { postAdaptiveCard: async () => { throw new Error('should_not_send') } },
    operationalBaseUrl: 'https://triage.example.test/' }
  expect(await processNoProgressReminder({ ...input, reused: true })).toMatchObject({ status: 'deferred' })
  await createNotificationSettingsStore({ outputDir }).update({ expectedRevision: 0, noProgressEnabled: false, humanReviewEnabled: false })
  expect(await processNoProgressReminder(input)).toMatchObject({ status: 'disabled' })
})

it('does not send the current cycle after disable and same-cycle re-enable', async () => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2027-01-04T12:00:00.000Z'))
  const outputDir = await output()
  const settings = createNotificationSettingsStore({ outputDir, now: () => NOW })
  const posted = []
  await settings.update({ expectedRevision: 0, noProgressEnabled: false, humanReviewEnabled: false })
  const input = { outputDir, projection, now: NOW, settingsStore: settings,
    operationalBaseUrl: 'https://triage.example.test/',
    clients: { postAdaptiveCard: async (...args) => posted.push(args) } }
  expect(await processNoProgressReminder(input)).toMatchObject({ status: 'disabled' })
  await settings.update({ expectedRevision: 1, noProgressEnabled: true })
  expect(await processNoProgressReminder(input)).toMatchObject({ status: 'disabled' })
  expect(posted).toEqual([])
  const state = JSON.parse(await (await import('node:fs/promises')).readFile(
    join(outputDir, 'runtime/reminders/v1.json'), 'utf8'))
  const due = state.occurrences.filter((item) => item.cycleAt === NOW)
  expect(due).toHaveLength(2)
  expect(due).toEqual(expect.arrayContaining([
      expect.objectContaining({ queue: 'no-progress', status: 'cancelled', attempts: 0 }),
      expect.objectContaining({ queue: 'human-review', status: 'cancelled', attempts: 0 }),
  ]))
  const savedSettings = await settings.read()
  expect(savedSettings.notBefore.noProgressEnabled).toBe('2026-11-23T01:00:00.000Z')
  expect(Date.parse(savedSettings.notBefore.noProgressEnabled)).toBeGreaterThan(Date.parse(NOW))
})

it('retries an uncertain post with the same occurrence and immutable snapshot', async () => {
  const outputDir = await output()
  const input = { outputDir, projection, now: NOW,
    operationalBaseUrl: 'https://triage.example.test/',
    env: { TEAMS_WEBHOOK_URL: 'https://teams.invalid/webhook' },
    clients: { postAdaptiveCard: async () => { throw new Error('network timeout') } } }
  const uncertain = await processNoProgressReminder(input)
  expect(uncertain.status).toBe('uncertain')
  const sent = []
  const retry = await processNoProgressReminder({ ...input, now: '2026-11-09T02:00:00.000Z',
    clients: { postAdaptiveCard: async (...args) => sent.push(args) } })
  expect(retry.status).toBe('delivered')
  const state = JSON.parse(await (await import('node:fs/promises')).readFile(join(outputDir, 'runtime/reminders/v1.json'), 'utf8'))
  const due = state.occurrences.filter((item) => item.cycleAt === NOW)
  expect(due).toHaveLength(2)
  expect(due[0]).toMatchObject({ status: 'delivered', attempts: 2 })
  expect(due[0].receipts).toHaveLength(2)
  expect(sent).toHaveLength(1)
})

it('marks an expired cycle missed without a historical catch-up send', async () => {
  const outputDir = await output()
  const result = await processNoProgressReminder({ outputDir, projection,
    now: '2026-11-10T00:00:00.000Z', clients: { postAdaptiveCard: async () => { throw new Error('should_not_send') } } })
  expect(result).toMatchObject({ status: 'idle', missedCycles: [
    { status: 'missed', cycleAt: '2026-10-26T01:00:00.000Z', queue: 'no-progress' },
    { status: 'missed', cycleAt: '2026-10-26T01:00:00.000Z', queue: 'human-review' },
    { status: 'missed', cycleAt: '2026-11-09T01:00:00.000Z', queue: 'no-progress' },
    { status: 'missed', cycleAt: '2026-11-09T01:00:00.000Z', queue: 'human-review' },
  ] })
})
