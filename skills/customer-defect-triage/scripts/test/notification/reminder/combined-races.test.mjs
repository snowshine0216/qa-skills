import { expect, it } from 'vitest'
import { fixture, DUE, occurrences } from './fixtures.mjs'
import { createNotificationSettingsStore } from '../../../lib/notification/reminder/settingsStore.mjs'
import { createReminderOccurrenceStore } from '../../../lib/notification/reminder/occurrenceStore.mjs'
import { buildAdaptiveCardPayload } from '../../../../../../lib/teams/client.mjs'

const due = async (h) => (await occurrences(h)).filter((item) => item.cycleAt === DUE)
const scheduled = (h) => h.posted.filter((payload) => JSON.stringify(payload).includes('unique issues'))
const settings = (h) => createNotificationSettingsStore({ outputDir: h.outputDir, now: () => DUE })

it('deduplicates both queue identities through concurrent, same-hour and restarted refreshes', async () => {
  const h = await fixture({ noProgressOnly: false })
  const results = await Promise.allSettled([h.refresh(), h.refresh()])
  expect(results.some((result) => result.status === 'fulfilled')).toBe(true)
  await h.refresh()
  await h.refresh('2026-11-09T02:00:00.000Z')
  expect(scheduled(h)).toHaveLength(1)
  expect((await due(h)).map(({ queue, attempts, status }) => ({ queue, attempts, status }))).toEqual([
    { queue: 'no-progress', attempts: 1, status: 'delivered' },
    { queue: 'human-review', attempts: 1, status: 'delivered' },
  ])
})

it('cancels only the disabled uncertain section and retains both histories after restart', async () => {
  const h = await fixture({ noProgressOnly: false })
  await h.refresh(DUE, { clients: { postAdaptiveCard: async () => { throw new Error('network timeout') } } })
  await settings(h).update({ expectedRevision: 0, humanReviewEnabled: false })
  await h.refresh('2026-11-09T02:00:00.000Z')
  expect(scheduled(h)).toHaveLength(1)
  expect(JSON.stringify(scheduled(h)[0])).not.toContain('Needs AI or human schedule')
  const state = await due(h)
  expect(state.find((item) => item.queue === 'human-review')).toMatchObject({ status: 'cancelled', attempts: 1,
    receipts: [{ status: 'uncertain' }] })
  expect(state.find((item) => item.queue === 'no-progress')).toMatchObject({ status: 'delivered', attempts: 2,
    receipts: [{ status: 'uncertain' }, { status: 'success' }] })
})

it('records real combined success even if a sibling is switched OFF during the in-flight request', async () => {
  const h = await fixture({ noProgressOnly: false })
  const clients = { postAdaptiveCard: async (_url, body, actions, mentions) => {
    if (JSON.stringify(body).includes('unique issues')) await settings(h).update({ expectedRevision: 0, humanReviewEnabled: false })
    h.posted.push(buildAdaptiveCardPayload(body, actions, mentions))
  } }
  expect((await h.refresh(DUE, { clients })).notification.reminder.status).toBe('delivered')
  expect((await due(h)).every((item) => item.status === 'delivered')).toBe(true)
  await settings(h).update({ expectedRevision: 1, humanReviewEnabled: true })
  await h.refresh('2026-11-09T02:00:00.000Z')
  expect(scheduled(h)).toHaveLength(1)
  expect((await due(h)).every((item) => item.attempts === 1)).toBe(true)
})

it.each(['success', 'uncertain'])('retains truthful combined %s outcomes when expiry happens in flight', async (outcome) => {
  const h = await fixture({ noProgressOnly: false })
  const persistence = createReminderOccurrenceStore({ outputDir: h.outputDir })
  const clients = { postAdaptiveCard: async (_url, body) => {
    if (!JSON.stringify(body).includes('unique issues')) return
    for (const queue of ['no-progress', 'human-review']) await persistence.miss(DUE, '2026-11-09T16:00:00.000Z', queue)
    if (outcome === 'uncertain') throw new Error('network timeout')
  } }
  await h.refresh('2026-11-09T15:59:00.000Z', { clients })
  expect((await due(h)).every((item) => item.status === (outcome === 'success' ? 'delivered' : 'missed'))).toBe(true)
  expect((await due(h)).every((item) => item.receipts[0].reason === 'cycle_expired_during_send')).toBe(true)
  await h.refresh('2026-11-10T01:00:00.000Z')
  expect((await due(h)).every((item) => item.attempts === 1)).toBe(true)
})
