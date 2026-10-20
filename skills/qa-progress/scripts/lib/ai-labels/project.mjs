import { AI_LABELS } from '../sources/definitions.mjs'
import { readAiLabelIssues } from './sources.mjs'

// T13-10 (addendum A1 D19, D20, D27): an issue is AI-involved (M12) when it carries any of these labels.
// `ai-escaped` (M13) is deliberately not one of them.
export const AI_INVOLVED_LABELS = ['ai-discovered', 'ai-filed', 'ai-assisted', 'ai-fix-confirmation']
const AI_ESCAPED_LABEL = 'ai-escaped'

export const isAiInvolved = aiLabels => aiLabels.some(label => AI_INVOLVED_LABELS.includes(label))

// Newest created first, then by key (R13.1).
const byCreatedDesc = (left, right) =>
  (right.createdAt ?? '').localeCompare(left.createdAt ?? '') || left.issueKey.localeCompare(right.issueKey, 'en', { numeric: true })

const rowOf = ({ issueKey, project, issuetype, createdAt, aiLabels, signal, presence }) => ({ issueKey, project, issuetype, createdAt,
  aiLabels, signal, presence, aiInvolved: isAiInvolved(aiLabels), hasAiEscaped: aiLabels.includes(AI_ESCAPED_LABEL) })

const isCounted = row => row.presence === 'listed'

// createdAt is stored as a UTC+8 ISO instant, so its first 16 characters are the UTC+8 wall time.
const createdText = createdAt => (createdAt ? `${createdAt.slice(0, 16).replace('T', ' ')} (UTC+8)` : '–')
const rowLine = row => `${row.issueKey} · ${row.project} ${row.issuetype} · created ${createdText(row.createdAt)} · ` +
  `${row.aiLabels.join(', ') || 'no AI label'} · ${row.signal} · ${row.presence}${isCounted(row) && row.aiInvolved ? ' · AI-involved' : ''}`

// R13.1: totals count listed issues only; a gone row is shown but never counted.
function summaryOf(rows) {
  const listed = rows.filter(isCounted)
  const countOf = predicate => listed.filter(predicate).length
  return { aiInvolved: countOf(row => row.aiInvolved),
    labels: Object.fromEntries(AI_LABELS.map(label => [label, countOf(row => row.aiLabels.includes(label))])),
    unlabelledCandidates: countOf(row => row.signal === 'miss-scan') }
}

const summaryLineOf = ({ aiInvolved, labels, unlabelledCandidates }) => [`AI-involved ${aiInvolved}`,
  ...AI_LABELS.map(label => `${label} ${labels[label]}`), `unlabelled candidates ${unlabelledCandidates}`].join(' · ')

// `status --views ai-labels` (R13.1): one row per ai-label-issue record. No confirmation state until T13-11.
export async function aiLabelsView(store) {
  const rows = (await readAiLabelIssues(store)).sort(byCreatedDesc).map(rowOf)
  const summary = summaryOf(rows)
  return { rows, lines: rows.map(rowLine), summary, summaryLine: summaryLineOf(summary) }
}
