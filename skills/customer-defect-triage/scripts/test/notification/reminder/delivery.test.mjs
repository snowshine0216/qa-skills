import { afterEach, expect, it, vi } from 'vitest'
import { refreshHour } from '../../../../deploy/refresh-hour.mjs'
import { createNotificationSettingsStore } from '../../../lib/notification/reminder/settingsStore.mjs'
import { DUE, fixture, occurrences } from './fixtures.mjs'

const START = '2026-11-09T15:59:59.000Z'
const EXPIRED = '2026-11-09T16:00:01.000Z'
const LATER = '2026-11-09T02:00:00.000Z'
const due = async (h) => (await occurrences(h)).filter((item) => item.cycleAt === DUE)
const refresh = (h, clock) => refreshHour({ ...h.options, clients: {},
  now: undefined, runId: undefined, clock })

afterEach(() => vi.restoreAllMocks())

const transport = (clock, firstResponse) => {
  const posts = []
  const nativeTimeout = globalThis.setTimeout
  // Bound the original adapter's backoff during RED without replacing the adapter.
  vi.spyOn(globalThis, 'setTimeout').mockImplementation((callback, delay, ...args) =>
    nativeTimeout(callback, delay >= 1000 && delay <= 31000 ? 0 : delay, ...args))
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, request) => {
    expect(url).toBe('https://example.invalid/fixture')
    expect(request.method).toBe('POST')
    posts.push({ at: clock(), payload: JSON.parse(request.body) })
    return posts.length === 1 ? firstResponse() : { ok: true, status: 200 }
  })
  return posts
}

it('does not retry the default transport after Monday expires and timestamps its uncertain completion', async () => {
  const h = await fixture({ noProgressOnly: false })
  let current = START
  const posts = transport(() => current, () => ({ ok: false, status: 503, text: async () => {
    current = EXPIRED
    return 'temporarily unavailable'
  } }))
  const first = (await refresh(h, () => current)).notification.reminder
  expect(posts.map((post) => post.at)).toEqual([START])
  expect(first.status).toBe('uncertain')
  const saved = await due(h)
  expect(saved).toHaveLength(2)
  for (const item of saved) expect(item).toMatchObject({ status: 'uncertain', attempts: 1,
    updatedAt: EXPIRED, receipts: [{ status: 'uncertain', sent: false, at: EXPIRED }] })
  expect((await refresh(h, () => current)).notification.reminder.status).toBe('idle')
  const missed = await due(h)
  for (const item of missed) {
    const original = saved.find((entry) => entry.id === item.id)
    expect(item).toMatchObject({ id: original.id, snapshotId: original.snapshotId,
      status: 'missed', attempts: 1, receipts: original.receipts })
  }
  expect(posts).toHaveLength(1)
})

it('does not hide a retry after both saved toggles turn OFF following a 503', async () => {
  const h = await fixture({ noProgressOnly: false })
  let current = DUE
  const settings = createNotificationSettingsStore({ outputDir: h.outputDir, now: () => current })
  const posts = transport(() => current, () => ({ ok: false, status: 503, text: async () => {
    await settings.update({ expectedRevision: 0, noProgressEnabled: false, humanReviewEnabled: false })
    current = '2026-11-09T01:00:01.000Z'
    return 'temporarily unavailable'
  } }))
  expect((await refresh(h, () => current)).notification.reminder.status).toBe('uncertain')
  expect(posts).toHaveLength(1)
  expect(await settings.read()).toMatchObject({ noProgressEnabled: false, humanReviewEnabled: false })
  const initial = await due(h)
  current = LATER
  expect((await refresh(h, () => current)).notification.reminder.status).toBe('disabled')
  const cancelled = await due(h)
  expect(cancelled).toHaveLength(2)
  for (const item of cancelled) {
    const original = initial.find((entry) => entry.id === item.id)
    expect(item).toMatchObject({ id: original.id, snapshotId: original.snapshotId,
      status: 'cancelled', attempts: 1, receipts: original.receipts })
    expect(item.receipts).toMatchObject([{ status: 'uncertain', sent: false, at: '2026-11-09T01:00:01.000Z' }])
  }
  expect(posts).toHaveLength(1)
})

it.each([
  ['noProgressEnabled', 'no-progress', 'No progress ≥14 days', 'Needs AI or human schedule'],
  ['humanReviewEnabled', 'human-review', 'Needs AI or human schedule', 'No progress ≥14 days'],
])('retries only the enabled sibling on a later healthy refresh after %s turns OFF', async (key, queue, disabledTitle, enabledTitle) => {
  const h = await fixture({ noProgressOnly: false })
  let current = DUE
  const settings = createNotificationSettingsStore({ outputDir: h.outputDir, now: () => current })
  const posts = transport(() => current, () => ({ ok: false, status: 503, text: async () => {
    await settings.update({ expectedRevision: 0, [key]: false })
    return 'temporarily unavailable'
  } }))
  expect((await refresh(h, () => current)).notification.reminder.status).toBe('uncertain')
  expect(posts).toHaveLength(1)
  const initial = await due(h)
  expect(initial).toHaveLength(2)
  for (const item of initial) expect(item).toMatchObject({ status: 'uncertain', attempts: 1,
    receipts: [{ status: 'uncertain', at: DUE, payload: posts[0].payload }] })
  current = LATER
  const retried = await refresh(h, () => current)
  expect(retried.projection.health.status).toBe('ok')
  expect(retried.notification.reminder.status).toBe('delivered')
  expect(posts.map((post) => post.at)).toEqual([DUE, LATER])
  expect(JSON.stringify(posts[1].payload)).toContain(enabledTitle)
  expect(JSON.stringify(posts[1].payload)).not.toContain(disabledTitle)
  expect(JSON.stringify(posts.map((post) => post.payload))).not.toMatch(/<at>|msteams|Mentions/)
  const saved = await due(h)
  for (const item of saved) {
    const original = initial.find((entry) => entry.id === item.id)
    expect(item).toMatchObject({ id: original.id, snapshotId: original.snapshotId })
    expect(item.receipts[0]).toEqual(original.receipts[0])
    expect(item.status).toBe(item.queue === queue ? 'cancelled' : 'delivered')
    expect(item.attempts).toBe(item.queue === queue ? 1 : 2)
    if (item.queue !== queue) {
      expect(item.receipts).toHaveLength(2)
      expect(item.receipts[1]).toMatchObject({ status: 'success', sent: true, at: LATER, payload: posts[1].payload })
      expect(JSON.stringify(posts[1].payload)).toContain(`snapshot=${original.snapshotId}`)
    }
  }
  current = '2026-11-09T03:00:00.000Z'
  await refresh(h, () => current)
  expect(posts).toHaveLength(2)
  expect(await due(h)).toEqual(saved)
})

it.each(['success', 'uncertain'])('keeps an in-flight default transport %s honest after OFF and midnight', async (outcome) => {
  const h = await fixture({ noProgressOnly: false })
  let current = START
  const settings = createNotificationSettingsStore({ outputDir: h.outputDir, now: () => current })
  const posts = transport(() => current, async () => {
    await settings.update({ expectedRevision: 0, noProgressEnabled: false, humanReviewEnabled: false })
    current = EXPIRED
    if (outcome === 'uncertain') throw new Error('network timeout')
    return { ok: true, status: 200 }
  })
  expect((await refresh(h, () => current)).notification.reminder.status)
    .toBe(outcome === 'success' ? 'delivered' : 'uncertain')
  const saved = await due(h)
  expect(saved).toHaveLength(2)
  for (const item of saved) expect(item).toMatchObject({
    status: outcome === 'success' ? 'delivered' : 'uncertain', attempts: 1,
    receipts: [{ status: outcome, sent: outcome === 'success', at: EXPIRED }],
  })
  await refresh(h, () => current)
  expect((await due(h)).map((item) => item.status)).toEqual(outcome === 'success'
    ? ['delivered', 'delivered'] : ['missed', 'missed'])
  expect(posts).toHaveLength(1)
})
