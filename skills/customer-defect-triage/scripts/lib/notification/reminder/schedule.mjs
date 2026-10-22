// Changing this anchor requires a new schedule version and an explicit migration.
export const REMINDER_SCHEDULE = Object.freeze({
  version: 'customer-defect-triage/fortnightly-reminder/v1',
  anchor: '2026-10-26T01:00:00.000Z', timeZone: 'Asia/Shanghai', periodDays: 14,
})
const ANCHOR = Date.parse(REMINDER_SCHEDULE.anchor)
const PERIOD = 14 * 24 * 60 * 60 * 1000
const DUE_WINDOW = 15 * 60 * 60 * 1000

const epochOf = (value) => {
  const epoch = typeof value === 'number' ? value : Date.parse(value)
  return Number.isFinite(epoch) ? epoch : null
}

const occurrenceOf = (index) => new Date(ANCHOR + index * PERIOD).toISOString()

export const dueCycleAt = (value) => {
  const now = epochOf(value)
  if (now === null || now < ANCHOR) return null
  const index = Math.floor((now - ANCHOR) / PERIOD)
  const due = ANCHOR + index * PERIOD
  return now < due + DUE_WINDOW ? occurrenceOf(index) : null
}

export const latestCycleAt = (value) => {
  const now = epochOf(value)
  if (now === null || now < ANCHOR) return null
  return occurrenceOf(Math.floor((now - ANCHOR) / PERIOD))
}

export const expiredCyclesAt = (value) => {
  const now = epochOf(value)
  if (now === null || now < ANCHOR + DUE_WINDOW) return []
  const latest = Math.floor((now - ANCHOR - DUE_WINDOW) / PERIOD)
  return Array.from({ length: latest + 1 }, (_, index) => occurrenceOf(index))
}

export const nextReminderAt = (value) => {
  const now = epochOf(value)
  if (now === null) throw new Error('invalid_reminder_time')
  const elapsed = Math.max(0, now - ANCHOR)
  const index = Math.floor(elapsed / PERIOD) + 1
  const candidate = ANCHOR + index * PERIOD
  return new Date(now < ANCHOR ? ANCHOR : candidate).toISOString()
}

export const dueWindowEnd = (cycle) => {
  const due = epochOf(cycle)
  if (due === null || due < ANCHOR || (due - ANCHOR) % PERIOD !== 0) return null
  return due + DUE_WINDOW
}

export const cycleDate = (cycle) => {
  const due = epochOf(cycle)
  return due === null ? null : new Date(due - 60 * 60 * 1000).toISOString().slice(0, 10)
}
