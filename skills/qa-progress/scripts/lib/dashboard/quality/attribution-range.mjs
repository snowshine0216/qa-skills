import { qualifyAttributionMembership } from '../../attribution/metrics/membership.mjs'
import { authoritativeInstant } from '../calendar/proof-time.mjs'
import { projectIssueAttribution } from '../../attribution/metrics/project.mjs'
import { calendarRange } from '../calendar/dates.mjs'
import { canonicalJson } from '../../../../../../lib/q4-workflow/evidence/codec.mjs'
import { attributionCoverage } from './attribution-coverage.mjs'
import { currentLedgers, withEmptyLedgers } from '../../attribution/metrics/ledgers.mjs'
export function projectAttributionRange({ sources, range, now, sourceRead = null }) {
  const evidence = sources.flatMap(source => source.envelope?.attributionEvidence ? [{ ...withEmptyLedgers(source.envelope.attributionEvidence), inputs: source.envelope.inputs ?? [], source: { id: source.id, path: source.path, sha256: source.sha256 }, nativeBinding: source.id === source.envelope.id && source.path === source.envelope.path && source.sha256 === source.envelope.sha256 && source.id.startsWith('issue-attribution:') }] : [])
  // Stable presentation only: no order or capture hash establishes temporal authority.
  evidence.sort((a, b) => canonicalJson(a).localeCompare(canonicalJson(b)))
  const issues = evidence.flatMap(entry => entry.issues), confirmations = evidence.flatMap(entry => entry.confirmations.map(answer => ({ ...answer,
    capture: { ...entry.source, observedAt: entry.observedAt, inputs: entry.inputs ?? [], acquisition: entry.acquisition } })))
  const knowledgeCutoff = (authoritativeInstant(now) == null ? null : now) ?? evidence.map(entry => entry.observedAt).sort().at(-1) ?? range.end
  const coverage = attributionCoverage(evidence, knowledgeCutoff, sourceRead)
  const project = window => ({ ...qualifyAttributionMembership(projectIssueAttribution({ issues, confirmations, window, knowledgeCutoff, coverage }), evidence, knowledgeCutoff), knowledgeCutoff: evidence.length ? knowledgeCutoff : null })
  return { sourceRead, span: { ...project(range), ledgers: currentLedgers(evidence) }, days: range.days.map(date => { const { knowledgeCutoff: cutoff, ...day } = project(calendarRange(date,date)); return { date, ...day } }), readOnly: true }
}
