import { canonicalJson } from '../../../../../../lib/q4-workflow/evidence/codec.mjs'
import { authoritativeInstant } from '../../dashboard/calendar/proof-time.mjs'
const time = value => authoritativeInstant(typeof value === 'string' ? value.replace(/([+-]\d\d)(\d\d)$/, '$1:$2') : value)
const ordered = entries => [...new Map(entries.map(entry => [canonicalJson(entry), entry])).values()]
  .sort((a, b) => canonicalJson(a).localeCompare(canonicalJson(b)))
const possiblePositive = entry => entry.snapshot.type === 'ai-close-confirmation'
  ? entry.snapshot.aiClose !== false : !Array.isArray(entry.snapshot.labels)
    || entry.snapshot.labels.some(label => ['discovered', 'filed', 'assisted'].includes(label))
function provenJoin(answers, issues, identityOf) {
  const { provider, snapshot } = answers[0]
  const matches = issues.filter(issue => issue.provider === provider && issue.key === snapshot.issueKey && identityOf(issue))
  const ids = [...new Set(matches.map(identityOf))]
  if (ids.length !== 1) return false
  const history = issues.filter(issue => identityOf(issue) === ids[0])
  const created = history.map(issue => time(issue.createdAt))
  return created.length > 0 && created.every(value => value != null && value === created[0])
}
function qualification(answers) {
  const timed = answers.filter(entry => time(entry.recordedAt) != null)
  const latest = timed.length ? Math.max(...timed.map(entry => time(entry.recordedAt))) : null
  const effective = answers.filter(entry => time(entry.recordedAt) == null || time(entry.recordedAt) === latest)
  const positive = effective.some(possiblePositive), first = answers[0]
  return { code: 'ATTRIBUTION_UNJOINED_ANSWER', provider: first.provider, key: first.snapshot.issueKey,
    answerType: first.snapshot.type, identity: 'unproven', createdCohort: 'unproven',
    contribution: positive ? 'unproven-positive' : 'noncontributing',
    reason: 'Accepted answer association is inspectable; immutable issue identity and created cohort are unproven.',
    answers: ordered(answers), effectiveAnswers: ordered(effective) }
}
// Association uses eligible source history, including cohorts outside the selected window.
// It never manufactures an issue or treats an alias as immutable identity.
export function qualifyUnjoinedAnswers({ issues, confirmations, cutoff, identityOf }) {
  const eligibleIssues = issues.filter(issue => time(issue.observedAt) != null && time(issue.observedAt) <= cutoff)
  const providers = [...new Set(eligibleIssues.filter(identityOf).map(issue => issue.provider))]
  const eligible = confirmations.filter(entry => entry.snapshot && ['ai-label-confirmation', 'ai-close-confirmation'].includes(entry.snapshot.type)
    && (time(entry.recordedAt) == null || time(entry.recordedAt) <= cutoff))
    .map(entry => ({ ...entry, ...(entry.provider == null && providers.length === 1 ? { provider: providers[0] } : {}) }))
  const groups = Map.groupBy(eligible, entry => canonicalJson([entry.provider ?? null, entry.snapshot.issueKey, entry.snapshot.type]))
  const unjoinedAnswers = [], joined = []
  for (const answers of groups.values()) {
    if (provenJoin(answers, eligibleIssues, identityOf)) joined.push(...answers)
    else unjoinedAnswers.push(qualification(answers))
  }
  const diagnostics = ordered(unjoinedAnswers)
  return { confirmations: ordered(joined), unjoinedAnswers: diagnostics,
    gaps: diagnostics.filter(answer => answer.contribution === 'unproven-positive') }
}
