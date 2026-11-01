import { calendarRange } from '../calendar/dates.mjs'
import { qualifyScriptRecord } from './retained.mjs'
const included = (record, range) => record.eligibility.state === 'included' && record.eventTime &&
  Date.parse(record.eventTime) >= Date.parse(range.start) && Date.parse(record.eventTime) < Date.parse(range.end)
function summary(records) {
  const components = records.reduce((sum, record) => {
    const outcome = record.effectiveValue?.outcome
    const key = outcome === 'fixed' ? record.script.verifiedFixed ? 'verifiedFixed' : 'unsupportedFixed' :
      outcome === 'not-fixed' ? 'notFixed' : outcome === 'blocked' ? 'blocked' : null
    return key ? { ...sum, [key]: sum[key] + 1 } : sum
  }, { verifiedFixed: 0, notFixed: 0, blocked: 0, unsupportedFixed: 0 })
  return { components, retainedCount: records.length, recordIds: records.map(record => record.id),
    status: records.length ? 'partial' : 'unknown', coverage: 'Retained supplied job/builds only; exhaustive jobs/day coverage is unknown.' }
}
const detailOf = record => ({ ...record.script, id: record.id, eventTime: record.eventTime,
  observedAt: record.observedAt, rawValue: record.rawValue, effectiveValue: record.effectiveValue,
  evidence: record.evidence, conflict: record.conflict })
function daily(date, records) {
  const contributors = records.filter(record => included(record, calendarRange(date, date)))
  return { date, ...summary(contributors), details: contributors.map(detailOf) }
}
export function projectScriptRange({ records, sources, range }) {
  const all = records.filter(record => record.kind === 'job-outcome').map(record => qualifyScriptRecord(record, sources))
  const selected = all.filter(record => included(record, range))
  const details = selected.map(detailOf)
  return { unit: 'job/build/TC outcomes', span: summary(selected), details,
    days: range.days.map(date => daily(date, all)),
    untimed: all.filter(record => !record.eventTime), excluded: all.filter(record => record.eligibility.state !== 'included'),
    rejectedMembers: sources.flatMap(source => source.envelope?.scriptEvidence?.rejectedMembers ?? []),
    producer: { status: 'unavailable', issue: '#1119', action: 'Automatic terminal outcome capture is unavailable. Register supplied immutable evidence to review retained outcomes.' } }
}
