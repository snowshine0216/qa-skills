import { calendarRange } from '../calendar/dates.mjs'
import { reviewInstant } from '../source.mjs'
import { IN_SCOPE_FROM } from '../../pr/suggest.mjs'
import { rateMeasure, halfEven } from '../../metrics/rounding.mjs'
import { validAnswer } from './source-reader.mjs'
import { qualifiedPr } from './retained.mjs'
import { reportedTcRate } from './components.mjs'
import { localConfirmationIndex, withLocalConfirmation } from './local-confirmation.mjs'
const confirmed = entry => entry.confirmation.state === 'confirmed' && validAnswer(entry.confirmation.answer?.confirmed)
function cohort(entries, kind) {
  const answers = entries.filter(entry => confirmed(entry) && entry.confirmation.answer.confirmed.kind === kind).map(entry => entry.confirmation.answer.confirmed)
  return { count: answers.length, assistance: { ...rateMeasure(answers.filter(answer => answer.humanAssisted).length, answers.length), unit: 'confirmed merged PRs' } }
}
function measures(entries) {
  const fixed = entries.filter(entry => confirmed(entry) && entry.confirmation.answer.confirmed.kind === 'ai-fix').map(entry => entry.confirmation.answer.confirmed)
  const tcRate = reportedTcRate(fixed)
  const coverage = entries.filter(confirmed).length
  return { aiFix: cohort(entries, 'ai-fix'), newAutomation: cohort(entries, 'new-automation'),
    other: entries.filter(entry => confirmed(entry) && entry.confirmation.answer.confirmed.kind === 'other').length,
    tcFixRate: { ...tcRate, unit: 'PR-reported TC observations', note: 'TCs within a PR are correlated; this interval may be too narrow.' },
    confirmationCoverage: { k: coverage, n: entries.length, rate: entries.length ? Number(halfEven(coverage / entries.length, 6)) : null, unit: 'retained in-scope merged PRs' },
    recordIds: entries.map(entry => entry.recordId), status: 'partial',
    exclusions: entries.filter(entry => !confirmed(entry)).map(entry => ({ recordId: entry.recordId, state: entry.confirmation.state })) }
}
const inRange = (entry, range) => reviewInstant(entry.mergedAt) && Date.parse(entry.mergedAt) >= Date.parse(IN_SCOPE_FROM) &&
  Date.parse(entry.mergedAt) >= Date.parse(range.start) && Date.parse(entry.mergedAt) < Date.parse(range.end) &&
  entry.state === 'closed' && !entry.draft
export function projectPrRange({ records, sources, range, prConfirmations = [] }) {
  const all = records.filter(record => record.kind === 'pull-request').map(record => qualifiedPr(record, sources))
  const answers = localConfirmationIndex(prConfirmations)
  const entries = all.filter(record => record.bound)
    .map(record => withLocalConfirmation({ ...record.pr, recordId: record.id, evidence: record.evidence }, answers))
  const membershipUncertain = all.filter(record => !record.bound && record.selection.state === 'ambiguous').map(record => record.id)
  return { span: measures(entries.filter(entry => inRange(entry, range))),
    days: range.days.map(date => ({ date, ...measures(entries.filter(entry => inRange(entry, calendarRange(date, date)))) })),
    details: entries, excluded: all.filter(record => !record.bound).map(record => record.id), membershipUncertain,
    coverage: 'Coverage of retained PRs only. Search selectors, cap and omissions cannot establish exhaustive historical coverage.' +
      (membershipUncertain.length ? ' Conflicting retained membership is uncertain; the denominator includes only known in-scope PRs.' : '') }
}
