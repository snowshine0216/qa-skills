import { actualInstant } from '../../review/contract.mjs'

export function weeklyPeriod(start, asOf) {
  if (!/^\d{4}-\d{2}-\d{2}T00:00:00\+08:00$/.test(start) || !actualInstant(asOf)) throw new Error('INVALID_PERIOD')
  const monday = new Date(Date.parse(start) + 8 * 3600000)
  if (monday.getUTCDay() !== 1 || monday.toISOString().slice(0, 10) !== start.slice(0, 10)) throw new Error('INVALID_PERIOD')
  const end = new Date(monday.getTime() + 7 * 86400000).toISOString().slice(0, 10) + 'T00:00:00+08:00'
  if (Date.parse(asOf) < Date.parse(start) || Date.parse(asOf) > Date.parse(end)) throw new Error('INVALID_PERIOD')
  return { start, end, timezone: 'Asia/Shanghai', boundary: 'half-open', partial: Date.parse(asOf) < Date.parse(end) }
}

export function reportEvents(records, period, asOf) {
  return records.flatMap(record => {
    const events = record.snapshot.observations?.length ? record.snapshot.observations.map(item => ({
      id: item.resultId ?? item.checkId, time: item.eventTime })) : [{ id: record.id,
      time: record.snapshot.eventTime ?? record.snapshot.facts?.actualAt }]
    return events.map(event => {
      const eventTime = event.time ?? { state: 'unknown', reason: 'Original event time not supplied' }
      const instant = typeof eventTime === 'string' ? eventTime : eventTime.state === 'known' ? eventTime.value : null
      const known = actualInstant(instant)
      const value = known ? Date.parse(instant) : null
      const periodState = !known ? 'unknown-event-time' : value < Date.parse(period.start) ? 'prior-period' :
        value >= Date.parse(period.end) ? 'next-period' : 'in-period'
      return { sourceId: record.id, eventId: event.id, eventTime: structuredClone(eventTime), periodState,
        includedAtCutoff: known ? periodState === 'in-period' && value <= Date.parse(asOf) : null,
        recordedAt: record.recordedAt, extractedAt: record.snapshot.extractedAt ?? record.snapshot.source?.extractedAt ?? null }
    })
  })
}
