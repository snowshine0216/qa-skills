// Issue history → resolve / reopen events and label dates. Pure.
// Reopen = a resolution being cleared, or a status leaving a done-category status.
const KEPT_FIELDS = new Set(['status', 'resolution', 'labels'])
const DAY_MS = 86400000

const isHistory = (h) => h && typeof h.created === 'string' && !Number.isNaN(Date.parse(h.created)) && Array.isArray(h.items)

export const normalizeHistories = (changelog) => {
  const histories = Array.isArray(changelog) ? changelog : changelog?.histories
  if (!Array.isArray(histories) || !histories.every(isHistory)) return null
  return histories
    .map((h) => ({ created: h.created, items: h.items.filter((i) => KEPT_FIELDS.has(i?.field)).map(({ field, fromString, toString }) => ({ field, fromString, toString })) }))
    .filter((h) => h.items.length > 0)
    .sort((a, b) => Date.parse(a.created) - Date.parse(b.created))
}

const filled = (value) => typeof value === 'string' && value.trim() !== ''

const itemSignal = (item, doneNames) => {
  if (item.field === 'resolution') return filled(item.fromString) === filled(item.toString) ? null : filled(item.toString) ? 'resolved' : 'reopened'
  if (item.field !== 'status') return null
  const from = doneNames.has(item.fromString)
  const to = doneNames.has(item.toString)
  return from === to ? null : to ? 'resolved' : 'reopened'
}

// One event per history entry; a reopen signal wins over a resolve signal in the same entry.
export const resolutionEvents = (histories, doneNames) =>
  histories.flatMap((h) => {
    const signals = h.items.map((item) => itemSignal(item, doneNames)).filter(Boolean)
    if (!signals.length) return []
    return [{ at: h.created, kind: signals.includes('reopened') ? 'reopened' : 'resolved' }]
  })

export const firstReopenAfterResolution = (events) => {
  const resolved = events.findIndex((e) => e.kind === 'resolved')
  if (resolved < 0) return null
  return events.slice(resolved + 1).find((e) => e.kind === 'reopened')?.at ?? null
}

const labelSet = (text) => new Set(filled(text) ? text.trim().split(/\s+/) : [])

export const labelAddedAt = (histories, label) =>
  histories.find((h) => h.items.some((i) => i.field === 'labels' && labelSet(i.toString).has(label) && !labelSet(i.fromString).has(label)))?.created ?? null

export const reopenedWithin = (events, fromAt, days) => {
  const start = Date.parse(fromAt)
  return events.some((e) => e.kind === 'reopened' && Date.parse(e.at) >= start && Date.parse(e.at) <= start + days * DAY_MS)
}

export const VERIFY_LABELS = Object.freeze(['ai-verify-pass', 'ai-fix-confirmation', 'ai-verify-block'])

export const summarizeHistory = (histories, doneNames) => {
  const events = resolutionEvents(histories, doneNames)
  return {
    events,
    reopenedAt: firstReopenAfterResolution(events),
    labelDates: Object.fromEntries(VERIFY_LABELS.map((label) => [label, labelAddedAt(histories, label)])),
  }
}
