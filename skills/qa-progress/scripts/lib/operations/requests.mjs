// Operation input contracts. Invalid identity or time fails before any read or write.
const isInstant = value => typeof value === 'string' && /T.*(?:Z|[+-]\d\d:\d\d)$/.test(value) && Number.isFinite(Date.parse(value))
const isText = value => typeof value === 'string' && value.trim() !== ''

// Date.parse rolls 2027-02-30 into March and T24:00 into the next day; a real date and
// hour read back as written (T11-05 QA F1, G2-F2).
function isCalendarInstant(value) {
  if (!isInstant(value)) return false
  const [, year, month, day, hour] = (/^(\d{4})-(\d\d)-(\d\d)T(\d\d)/.exec(value) ?? []).map(Number)
  return new Date(Date.UTC(year, month - 1, day)).getUTCDate() === day && hour <= 23
}

export function assertCollectRequest(input) {
  if (!isInstant(input?.now) || !isInstant(input.periodStart) || !isText(input.actor) || !isText(input.principal)) {
    throw new Error('INVALID_REQUEST')
  }
  if (input.overlapCursor !== undefined && input.overlapCursor !== null && !isInstant(input.overlapCursor)) {
    throw new Error('INVALID_REQUEST')
  }
}

export function assertStatusRequest(input) {
  if (!isCalendarInstant(input?.asOf)) throw new Error('INVALID_REQUEST')
}

// Only the weekly report exists so far (T11-07 adds month, T11-09 quarter); the cutoff cannot be in the future.
export function assertReportRequest(input, { period, asOf }) {
  if (period !== 'week' || !isCalendarInstant(asOf) || !isInstant(input?.now) || !isText(input.actor) || !Array.isArray(input.sources) ||
    Date.parse(asOf) > Date.parse(input.now)) throw new Error('INVALID_REQUEST')
}

export function assertBackfillRequest(input) {
  if (!isInstant(input?.now) || !isText(input.actor) || !Array.isArray(input.records)) throw new Error('INVALID_REQUEST')
}
