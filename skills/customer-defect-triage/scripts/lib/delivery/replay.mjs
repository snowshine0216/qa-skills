import { deriveMaterialDeltas } from '../notification/delta.mjs'
import { reduceOutboxState } from '../notification/outbox.mjs'
import { deliverOutboxItem } from './deliver.mjs'
import { scoreReplay } from './score.mjs'
import { deriveDeliverySummary } from './summary.mjs'

const TZ = 'Asia/Shanghai'

const tickDeltas = (tick) => {
  if (!tick.previous && !tick.next) return []
  return deriveMaterialDeltas({
    previous: tick.previous ?? { rows: [] },
    next: tick.next ?? { rows: [] },
  }).map((delta) => ({ ...delta, at: tick.now }))
}

const outcomeFor = (deliveries, item) => {
  if (!deliveries) return null
  return deliveries[item.dedupeKey] ?? (item.kind === 'hourly' ? deliveries.hourly : null) ?? null
}

const fixtureClients = (outcome) => {
  const send = async () => {
    if (outcome.status === 'success') return
    throw Object.assign(new Error(outcome.reason ?? 'failed'), {
      type: outcome.status === 'uncertain' ? 'SEND_FAILURE' : 'FAILED',
    })
  }
  return { postTeams: send, sendFeishu: send }
}

const isDeliverable = (item) => item.status === 'pending' || item.retry?.eligible === true

const applyReceipt = (outbox, receipt, now, timezone) => {
  const { payload: _payload, sent: _sent, recordedAt: _recordedAt, ...delta } = receipt
  return reduceOutboxState({ outbox, deltas: [delta], now, timezone })
}

const deliverTick = async ({ outbox, tick, story, timezone }) => {
  let state = outbox
  const sent = []
  for (const item of state.items.filter(isDeliverable)) {
    const outcome = outcomeFor(tick.deliveries, item)
    if (!outcome) continue
    const receipt = await deliverOutboxItem({
      item, story, health: tick.health ?? tick.next?.health ?? story?.health,
      previous: tick.previous, next: tick.next,
      actions: state.unsummarizedActions,
      clients: fixtureClients(outcome), now: tick.now,
    })
    sent.push({ item, receipt, payload: receipt.payload })
    state = applyReceipt(state, receipt, tick.now, timezone)
  }
  return { outbox: state, sent }
}

const storyOf = (fixture) => Object.freeze({
  ...deriveDeliverySummary({
    issues: fixture.issues ?? [],
    assignments: fixture.assignments ?? [],
  }),
  health: { status: 'ok' },
})

export const replayNotifications = async ({ fixture, directory } = {}) => {
  const timezone = fixture?.timezone ?? TZ
  const summary = storyOf(fixture ?? {})
  let outbox = null
  const sent = []
  for (const tick of fixture?.ticks ?? []) {
    const scheduled = reduceOutboxState({
      outbox, deltas: tickDeltas(tick), now: tick.now, timezone,
    })
    const delivered = await deliverTick({
      outbox: scheduled,
      tick,
      story: Object.freeze({ ...summary, health: tick.health ?? summary.health }),
      timezone,
    })
    outbox = delivered.outbox
    sent.push(...delivered.sent)
  }
  return scoreReplay({ outbox, sent, fixture, summary, directory })
}
