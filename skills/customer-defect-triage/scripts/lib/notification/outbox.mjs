import { occurrenceId } from './delta.mjs'
import {
  markActionsIncluded, partitionUnsummarized, recordInclusionReceipt,
} from './inclusion.mjs'

const TZ = 'Asia/Shanghai'
const CHANNELS = Object.freeze(['teams', 'feishu'])

const toEpochMs = (value) => {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value !== 'string' || value === '') return null
  const parsed = Date.parse(value)
  return Number.isFinite(parsed) ? parsed : null
}

const pad = (value) => String(value).padStart(2, '0')

const zonedParts = (ms, timeZone) => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(ms))
  const get = (type) => parts.find((part) => part.type === type)?.value
  return {
    hour: Number(get('hour')), minute: Number(get('minute')),
    date: `${get('year')}-${get('month')}-${get('day')}`,
  }
}

const zonedEpoch = (date, hour, minute, timeZone) => {
  const asUtc = Date.parse(`${date}T${pad(hour)}:${pad(minute)}:00.000Z`)
  const local = zonedParts(asUtc, timeZone)
  const localAsUtc = Date.parse(`${local.date}T${pad(local.hour)}:${pad(local.minute)}:00.000Z`)
  return asUtc - (localAsUtc - asUtc)
}

const primaryWindow = (summaryDate, timeZone) => Object.freeze({
  start: zonedEpoch(summaryDate, 0, 0, timeZone),
  end: zonedEpoch(summaryDate, 18, 0, timeZone),
})

const emptyOutbox = () => ({ items: [], unsummarizedActions: [], inclusionReceipts: [] })

const cloneOutbox = (outbox) => ({
  items: [...(outbox?.items ?? emptyOutbox().items)],
  unsummarizedActions: [...(outbox?.unsummarizedActions ?? [])],
  inclusionReceipts: [...(outbox?.inclusionReceipts ?? [])],
})

const freezeItem = (item) => Object.freeze({
  ...item,
  actionIds: Object.freeze([...(item.actionIds ?? [])]),
  primaryActionIds: Object.freeze([...(item.primaryActionIds ?? [])]),
  carriedForwardActionIds: Object.freeze([...(item.carriedForwardActionIds ?? [])]),
  attempts: Object.freeze([...(item.attempts ?? [])]),
  retry: Object.freeze({
    eligible: item.retry?.eligible === true,
    history: Object.freeze([...(item.retry?.history ?? [])]),
  }),
})

const freezeOutbox = (state) => Object.freeze({
  items: Object.freeze(state.items.map(freezeItem)),
  unsummarizedActions: Object.freeze(state.unsummarizedActions.map((action) => Object.freeze({
    ...action, includedBy: Object.freeze([...(action.includedBy ?? [])]),
  }))),
  inclusionReceipts: Object.freeze(state.inclusionReceipts.map((receipt) => Object.freeze({ ...receipt }))),
})

const pendingItem = (fields) => ({
  attempts: [], uncertainty: null, retry: { eligible: false, history: [] }, status: 'pending',
  actionIds: [], primaryActionIds: [], carriedForwardActionIds: [],
  primaryWindowCount: 0, carriedForwardCount: 0, ...fields,
})

const upsertItem = (items, item) => (
  items.some((existing) => existing.dedupeKey === item.dedupeKey) ? items : [...items, item]
)

const actionIdOf = (delta) => delta.actionId ?? occurrenceId(delta)

const rememberAction = (actions, delta, at) => {
  const actionId = actionIdOf(delta)
  if (actions.some((action) => action.actionId === actionId)) return actions
  return [...actions, { actionId, issueKey: delta.issueKey ?? null, kind: delta.kind, at, includedBy: [] }]
}

const ingestOrdinary = (state, delta, clock) => {
  const at = toEpochMs(delta.at ?? clock) ?? clock
  const actionId = actionIdOf(delta)
  return {
    ...state,
    unsummarizedActions: rememberAction(state.unsummarizedActions, { ...delta, actionId }, at),
    items: upsertItem(state.items, pendingItem({
      kind: 'hourly', channel: 'teams', dedupeKey: `hourly:teams:${actionId}`, actionIds: [actionId],
    })),
  }
}

const ingestAttention = (state, delta) => ({
  ...state,
  items: upsertItem(state.items, pendingItem({
    kind: 'attention-entry', channel: 'teams', issueKey: delta.issueKey ?? null,
    dedupeKey: `attention-entry:teams:${actionIdOf(delta)}`, actionIds: [actionIdOf(delta)],
  })),
})

const dailyItem = (summaryDate, channel, window, actions) => {
  const { primary, carried } = partitionUnsummarized(actions, channel, window)
  return pendingItem({
    kind: 'daily-summary', channel, summaryDate, dedupeKey: `${summaryDate}:${channel}`,
    actionIds: [...primary, ...carried].map((action) => action.actionId),
    primaryActionIds: primary.map((action) => action.actionId),
    carriedForwardActionIds: carried.map((action) => action.actionId),
    primaryWindowCount: primary.length, carriedForwardCount: carried.length,
  })
}

const enqueueDaily = (state, summaryDate, timeZone) => {
  const window = primaryWindow(summaryDate, timeZone)
  return CHANNELS.reduce((next, channel) => ({
    ...next, items: upsertItem(next.items, dailyItem(summaryDate, channel, window, next.unsummarizedActions)),
  }), state)
}

const isDailyTick = (local, deltas) => local.hour === 18 && local.minute === 0
  || (deltas ?? []).some((delta) => delta?.window === 'daily' || delta?.kind === 'daily-summary')

const matchReceipt = (item, receipt) => {
  if (receipt.dedupeKey) return item.dedupeKey === receipt.dedupeKey
  return item.kind === 'daily-summary'
    && item.channel === receipt.channel && item.summaryDate === receipt.summaryDate
}

const attemptOf = (receipt, now) => Object.freeze({
  status: receipt.status, reason: receipt.reason ?? null, at: now,
})

const applyConfirmed = (state, item, receipt, now) => {
  const actionIds = item.actionIds ?? []
  const added = actionIds
    .map((actionId) => recordInclusionReceipt({ actionId, channel: item.channel, receipt, now }))
    .filter(Boolean)
    .filter((next) => !state.inclusionReceipts.some((existing) =>
      existing.actionId === next.actionId && existing.channel === next.channel))
  const attempt = attemptOf(receipt, now)
  const delivered = freezeItem({
    ...item, status: 'delivered', uncertainty: null,
    attempts: [...(item.attempts ?? []), attempt],
    retry: { eligible: false, history: [...(item.retry?.history ?? []), attempt] },
  })
  return {
    items: state.items.map((entry) => (entry.dedupeKey === item.dedupeKey ? delivered : entry)),
    unsummarizedActions: item.kind === 'daily-summary'
      ? markActionsIncluded(state.unsummarizedActions, actionIds, item.channel)
      : state.unsummarizedActions,
    inclusionReceipts: item.kind === 'daily-summary'
      ? [...state.inclusionReceipts, ...added] : state.inclusionReceipts,
  }
}

const applyRetryable = (state, item, receipt, now) => {
  const attempt = attemptOf(receipt, now)
  const nextItem = {
    ...item, status: receipt.status,
    uncertainty: receipt.status === 'uncertain' ? { status: 'uncertain', reason: receipt.reason ?? null } : item.uncertainty,
    attempts: [...(item.attempts ?? []), attempt],
    retry: { eligible: true, history: [...(item.retry?.history ?? []), attempt] },
  }
  return { ...state, items: state.items.map((entry) => (entry.dedupeKey === item.dedupeKey ? nextItem : entry)) }
}

const applyReceipt = (state, receipt, now) => {
  const item = state.items.find((entry) => matchReceipt(entry, receipt))
  if (!item) return state
  return receipt.status === 'success' || receipt.status === 'confirmed' || receipt.status === 'included'
    ? applyConfirmed(state, item, receipt, now)
    : applyRetryable(state, item, receipt, now)
}

const ingestDeltas = (state, deltas, clock) => (deltas ?? []).reduce((next, delta) => {
  if (!delta || delta.kind === 'delivery-receipt' || delta.material === false) return next
  if (delta.kind === 'attention-entry') return ingestAttention(next, delta, clock)
  return ingestOrdinary(next, delta, clock)
}, state)

const applyReceipts = (state, deltas, clock) => (deltas ?? [])
  .filter((delta) => delta?.kind === 'delivery-receipt')
  .reduce((next, receipt) => applyReceipt(next, receipt, clock), state)

export const reduceOutboxState = ({ outbox = null, deltas = [], now, timezone = TZ } = {}) => {
  const clock = toEpochMs(now)
  const local = zonedParts(clock ?? Date.parse('2026-01-01T00:00:00.000Z'), timezone)
  const ingested = ingestDeltas(cloneOutbox(outbox), deltas, clock)
  const scheduled = isDailyTick(local, deltas) ? enqueueDaily(ingested, local.date, timezone) : ingested
  return freezeOutbox(applyReceipts(scheduled, deltas, clock))
}
