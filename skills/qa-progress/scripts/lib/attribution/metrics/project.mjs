import { canonicalJson } from '../../../../../../lib/q4-workflow/evidence/codec.mjs'
import { authoritativeInstant } from '../../dashboard/calendar/proof-time.mjs'
import { AI_LABEL_TRACKING_START, AI_LABELS } from '../../sources/definitions.mjs'
import { qualifyUnjoinedAnswers } from './unjoined-answers.mjs'
import { writeStateOf } from './write-state.mjs'
const time = value => authoritativeInstant(typeof value === 'string' ? value.replace(/([+-]\d\d)(\d\d)$/, '$1:$2') : value)
export const issueIdentity = issue => typeof issue.provider === 'string' && issue.provider && typeof issue.issueId === 'string' && /^\d+$/.test(issue.issueId) ? canonicalJson([issue.provider, issue.issueId]) : null
const known = (entry, cutoff, clock) => time(entry[clock]) != null && time(entry[clock]) <= cutoff
function latest(entries, clock, meaning) {
  if (!entries.length) return { value: null, ambiguous: false }
  const at = Math.max(...entries.map(entry => time(entry[clock])))
  const selected = entries.filter(entry => time(entry[clock]) === at)
  return { value: selected[0], ambiguous: new Set(selected.map(meaning)).size !== 1 }
}
const issueMeaning = row => canonicalJson([row.createdAt, [...(row.labels ?? [])].sort(), row.factsDigest, row.presence ?? 'listed'])
function answerFor(confirmations, aliases, type, cutoff, provider, singleProvider) {
  return latest(confirmations.filter(entry => entry.snapshot?.type === type && (entry.provider === provider || (entry.provider == null && singleProvider)) && aliases.includes(entry.snapshot.issueKey) && known(entry, cutoff, 'recordedAt')),
    'recordedAt', entry => canonicalJson(entry.snapshot))
}
function classify(issue, aliases, confirmations, cutoff, singleProvider) {
  const labels = issue.labels ?? [], d = answerFor(confirmations, aliases, 'ai-label-confirmation', cutoff, issue.provider, singleProvider)
  const r = answerFor(confirmations, aliases, 'ai-close-confirmation', cutoff, issue.provider, singleProvider)
  const answer = d.value?.snapshot, supported = ['discovered','filed','assisted']
  const validLabels = Array.isArray(answer?.labels) && answer.labels.every(label => supported.includes(label))
  const labelled = labels.some(label => AI_LABELS.includes(label))
  const validD = !d.ambiguous && validLabels && (answer.factsDigest === issue.factsDigest || labelled)
  const categories = Object.fromEntries(supported.map(label => [label, labels.includes(`ai-${label}`) || Boolean(validD && answer.labels.includes(label))]))
  const fixConfirmation = labels.includes('ai-fix-confirmation') || Boolean(!r.ambiguous && r.value?.snapshot.aiClose === true)
  const escaped = labels.includes('ai-escaped')
  return { ...categories, fixConfirmation, escaped, involved: Object.values(categories).some(Boolean) || fixConfirmation,
    dAnswer: d.value, rAnswer: r.value, answered: validD,
    answerGap: d.ambiguous || r.ambiguous ? 'ISSUE_ANSWER_AMBIGUOUS' : answer && !validD ? 'D_RECONFIRMATION_REQUIRED' : null }
}
export function projectIssueAttribution({ issues, confirmations = [], window, knowledgeCutoff, coverage = null }) {
  const cutoff = time(knowledgeCutoff)
  if (cutoff == null) throw new Error('ATTRIBUTION_CUTOFF_REQUIRED')
  const diagnosticIssues = issues.filter(issue => time(issue.observedAt) == null || known(issue, cutoff, 'observedAt'))
  const gaps = diagnosticIssues.filter(issue => !issueIdentity(issue)).map(issue => ({ key: issue.key, code: 'ISSUE_IDENTITY_UNPROVEN' }))
  const answers = qualifyUnjoinedAnswers({ issues, confirmations, cutoff, identityOf: issueIdentity })
  gaps.push(...answers.gaps)
  const singleProvider = new Set(issues.filter(issue => issueIdentity(issue) && known(issue, cutoff, 'observedAt')).map(issue => issue.provider)).size === 1
  const ids = [...new Set(issues.map(issueIdentity).filter(Boolean))].sort(), rows = []
  for (const id of ids) {
    const versions = issues.filter(issue => issueIdentity(issue) === id && known(issue, cutoff, 'observedAt'))
    const selected = latest(versions, 'observedAt', issueMeaning), issue = selected.value
    if (!issue) continue
    const aliases = [...new Set(versions.map(row => row.key).filter(Boolean))].sort()
    const created = time(issue.createdAt), conflicting = new Set(versions.map(row => time(row.createdAt))).size !== 1
    if (selected.ambiguous || conflicting || created == null) { gaps.push({ id, code: 'ISSUE_SOURCE_TIME_OR_ORDER_UNPROVEN' }); continue }
    if (created < time(AI_LABEL_TRACKING_START) || created < time(window.start) || created >= time(window.end)) continue
    const classification = classify(issue, aliases, answers.confirmations, cutoff, singleProvider)
    if (classification.answerGap) gaps.push({ id, code: classification.answerGap })
    rows.push({ ...issue, identity: id, aliases, ...classification, writeState: writeStateOf(issue, classification.dAnswer) })
  }
  const count = category => rows.filter(row => row[category]).length
  const questions = rows.filter(row => row.missCheck || row.dAnswer)
  const pending = questions.filter(row => !row.answered).map(row => row.key)
  const conflicts = rows.filter(row => row.escaped && row.involved).map(row => ({ id: row.identity, key: row.key, code: 'M12_M13_LABEL_CONFLICT' }))
  if (time(window.start) < time(AI_LABEL_TRACKING_START)) gaps.push({ code: 'OUTSIDE_SOURCE_SCOPE' })
  return { total: count('involved'), discovered: count('discovered'), filed: count('filed'), assisted: count('assisted'), fixConfirmation: count('fixConfirmation'), escaped: count('escaped'),
    unit: 'distinct issue', membershipClock: 'Jira createdAt', knowledgeCutoff, window, rows, conflicts, gaps, coverage, unjoinedAnswers: answers.unjoinedAnswers,
    missCheck: { eligible: questions.length, answered: questions.length - pending.length, pending },
    status: coverage?.status === 'complete' && !gaps.length && !pending.length && !conflicts.length ? 'complete' : rows.length ? 'partial' : 'unknown' }
}
