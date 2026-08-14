import { partitionUnsummarized } from '../notification/inclusion.mjs'

const CHANNELS = Object.freeze(['teams', 'feishu'])

export const actionIdOf = (item) => item?.actionId ?? item?.commandId ?? null

const isoAt = (at) => {
  if (typeof at === 'number' && Number.isFinite(at)) return new Date(at).toISOString()
  if (typeof at !== 'string' || at === '') return null
  const ms = Date.parse(at)
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null
}

const withIsoAt = (action) => {
  const at = isoAt(action?.at)
  return at == null ? action : { ...action, at }
}

const lacksReceipt = (action) =>
  CHANNELS.some((channel) => !(action?.includedBy ?? []).includes(channel))

const uniqueById = (actions) => {
  const seen = new Map()
  for (const action of actions) {
    const id = actionIdOf(action)
    if (id != null && !seen.has(id)) seen.set(id, action)
  }
  return [...seen.values()]
}

const missedDelivery = (actions, window) => CHANNELS.flatMap((channel) =>
  partitionUnsummarized(actions, channel, { start: window.start, end: window.end }).carried)

const afterClose = (actions, window) => actions.filter((action) =>
  isoAt(action?.at) != null && action.at > window.end && lacksReceipt(action))

export const carriedUnsummarized = (actions, window) => {
  const normalized = (actions ?? []).map(withIsoAt)
  return Object.freeze(uniqueById([...missedDelivery(normalized, window), ...afterClose(normalized, window)]))
}

export const resolveCarriedActions = (actions, movements) =>
  Object.freeze((actions ?? []).map((action) => {
    const id = actionIdOf(action)
    const match = (movements ?? []).find((item) => actionIdOf(item) === id)
    return Object.freeze({ ...(match ?? action) })
  }))
