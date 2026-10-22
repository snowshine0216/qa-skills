import { afterEach, expect, it, vi } from 'vitest'
import { createNotificationSettingsStore } from '../../../lib/notification/reminder/settingsStore.mjs'
import { DUE, fixture, occurrences } from './fixtures.mjs'

const due = async (h) => (await occurrences(h)).filter((item) => item.cycleAt === DUE)

afterEach(() => vi.restoreAllMocks())

const LATER = '2026-11-09T02:00:00.000Z'
const BODY_SECRET = 'opaque-provider-body-secret'
const bodies = [
  ['plain', 'Invalid payload'],
  ['original', 'Invalid payload field: upstream error (503)'],
  ['status fragments', 'HTTP 400 (429) (502) (503) (504) status=500'],
  ['native words', 'network timeout fetch failed UND_ERR_SOCKET UND_ERR_HEADERS_TIMEOUT AbortError'],
  ['nested rejection', 'Teams webhook rejected payload (400): invalid payload'],
  ['nested error', 'untrusted body\nTeams webhook error (503): unavailable'],
  ['credentials', `https://user:${BODY_SECRET}@example.invalid/webhook?token=${BODY_SECRET} authorization=${BODY_SECRET} (503)`],
]
// Expected reminder policy is independent of the shared adapter's internal retry policy (including 500).
const outcomes = [
  [400, 'failed', 'teams_webhook_rejected_400'],
  [401, 'failed', 'teams_webhook_rejected_401'],
  [403, 'failed', 'teams_webhook_rejected_403'],
  [404, 'failed', 'teams_webhook_rejected_404'],
  [408, 'failed', 'teams_webhook_rejected_408'],
  [422, 'failed', 'teams_webhook_rejected_422'],
  [500, 'failed', 'teams_webhook_error_500'],
  [501, 'failed', 'teams_webhook_rejected_501'],
  [429, 'uncertain', 'teams_webhook_error_429'],
  [502, 'uncertain', 'teams_webhook_error_502'],
  [503, 'uncertain', 'teams_webhook_error_503'],
  [504, 'uncertain', 'teams_webhook_error_504'],
]

const provider = (status, body) => vi.spyOn(globalThis, 'fetch').mockResolvedValue({
  ok: false, status, text: async () => body,
})

it('records HTTP 400 as failed when its response body mentions upstream error (503)', async () => {
  const h = await fixture({ noProgressOnly: false })
  const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: false, status: 400,
    text: async () => 'Invalid payload field: upstream error (503)' })

  const result = (await h.refresh(DUE, { clients: {} })).notification.reminder

  expect(fetch).toHaveBeenCalledTimes(1)
  expect(fetch.mock.calls[0][1].method).toBe('POST')
  expect(result.status).toBe('failed')
  const saved = await due(h)
  expect(saved).toHaveLength(2)
  for (const item of saved) expect(item).toMatchObject({ status: 'failed', attempts: 1,
    receipts: [{ status: 'failed', reason: 'teams_webhook_rejected_400', sent: false, at: DUE }] })
})

it.each(outcomes.flatMap(([status, outcome, reason]) => bodies.map(([label, body]) =>
  [status, label, body, outcome, reason])))('keeps HTTP %i authoritative with %s body and durably retries once',
async (status, _label, body, outcome, reason) => {
  const h = await fixture({ noProgressOnly: false })
  const fetch = provider(status, body)
  expect((await h.refresh(DUE, { clients: {} })).notification.reminder.status).toBe(outcome)
  expect(fetch).toHaveBeenCalledTimes(1)
  expect(fetch.mock.calls[0][1].method).toBe('POST')
  const initial = await due(h)
  expect(initial).toHaveLength(2)
  for (const item of initial) expect(item).toMatchObject({ status: outcome, attempts: 1,
    updatedAt: DUE, receipts: [{ status: outcome, reason, sent: false, at: DUE }] })
  expect(JSON.stringify(initial)).not.toContain(body)
  expect(JSON.stringify(initial)).not.toContain(BODY_SECRET)

  fetch.mockResolvedValue({ ok: true, status: 200 })
  expect((await h.refresh(LATER, { clients: {} })).notification.reminder.status).toBe('delivered')
  expect(fetch).toHaveBeenCalledTimes(2)
  expect(fetch.mock.calls[1][1].method).toBe('POST')
  const saved = await due(h)
  for (const item of saved) {
    const original = initial.find((entry) => entry.queue === item.queue)
    expect(item).toMatchObject({ id: original.id, snapshotId: original.snapshotId,
      status: 'delivered', attempts: 2, updatedAt: LATER })
    expect(item.receipts).toHaveLength(2)
    expect(item.receipts[0]).toEqual(original.receipts[0])
    expect(item.receipts[1]).toMatchObject({ status: 'success', reason: null, sent: true, at: LATER })
    expect(fetch.mock.calls[1][1].body).toContain(`snapshot=${original.snapshotId}`)
  }
  await h.refresh('2026-11-09T03:00:00.000Z', { clients: {} })
  expect(fetch).toHaveBeenCalledTimes(2)
  expect(await due(h)).toEqual(saved)
})

it.each([
  [400, 'failed', 'Teams webhook error (503)'],
  [503, 'uncertain', 'Teams webhook rejected payload (400)'],
  [500, 'failed', 'network timeout (503)'],
].flatMap(([status, outcome, body]) => ['disabled', 'expired'].map((guard) =>
  [status, guard, outcome, body])))('guards the later HTTP %i retry when %s',
async (status, guard, outcome, body) => {
  const h = await fixture({ noProgressOnly: false })
  const fetch = provider(status, body)
  expect((await h.refresh(DUE, { clients: {} })).notification.reminder.status).toBe(outcome)
  expect(fetch).toHaveBeenCalledTimes(1)
  const initial = await due(h)
  if (guard === 'disabled') {
    const settings = createNotificationSettingsStore({ outputDir: h.outputDir, now: () => LATER })
    await settings.update({ expectedRevision: 0, noProgressEnabled: false, humanReviewEnabled: false })
  }
  fetch.mockResolvedValue({ ok: true, status: 200 })
  const later = guard === 'expired' ? '2026-11-09T16:00:01.000Z' : LATER
  expect((await h.refresh(later, { clients: {} })).notification.reminder.status)
    .toBe(guard === 'disabled' ? 'disabled' : 'idle')
  const saved = await due(h)
  expect(saved).toHaveLength(2)
  for (const item of saved) {
    const original = initial.find((entry) => entry.queue === item.queue)
    expect(item).toMatchObject({ id: original.id, snapshotId: original.snapshotId, attempts: 1,
      status: guard === 'disabled' ? 'cancelled' : 'missed', receipts: original.receipts })
  }
  expect(fetch).toHaveBeenCalledTimes(1)
})
