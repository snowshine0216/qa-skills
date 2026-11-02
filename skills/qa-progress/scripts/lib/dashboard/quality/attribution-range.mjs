import { authoritativeInstant } from '../calendar/proof-time.mjs'
import { projectIssueAttribution } from '../../attribution/metrics/project.mjs'
import { calendarRange } from '../calendar/dates.mjs'
export function projectAttributionRange({ sources, range, now, sourceRead = null }) {
  const evidence = sources.flatMap(source => source.envelope?.attributionEvidence ? [source.envelope.attributionEvidence] : [])
  const issues = evidence.flatMap(entry => entry.issues), confirmations = evidence.flatMap(entry => entry.confirmations)
  const knowledgeCutoff = (authoritativeInstant(now) == null ? null : now) ?? evidence.map(entry => entry.observedAt).sort().at(-1) ?? range.end
  const latest = evidence.filter(entry => Date.parse(entry.observedAt) <= Date.parse(knowledgeCutoff)).sort((a,b) => Date.parse(a.observedAt)-Date.parse(b.observedAt)).at(-1)
  const currentFailed = sourceRead && sourceRead.state !== 'succeeded' && Date.parse(sourceRead.readAt) <= Date.parse(knowledgeCutoff)
  const coverage = { status: currentFailed ? 'partial' : latest?.status ?? 'unknown', reason: latest ? 'Current source read and D-answer coverage are separate.' : 'ATTRIBUTION_SOURCE_UNAVAILABLE', gaps: latest?.gaps ?? [] }
  const project = window => ({ ...projectIssueAttribution({ issues, confirmations, window, knowledgeCutoff, coverage }), knowledgeCutoff: evidence.length ? knowledgeCutoff : null })
  return { sourceRead, span: project(range), days: range.days.map(date => { const { knowledgeCutoff: cutoff, ...day } = project(calendarRange(date,date)); return { date, ...day } }), readOnly: true }
}
