import { AI_LABELS, PERSONAL_ACCOUNT, Q4_TRACKING_LABEL } from '../sources/definitions.mjs'
import { utc8InstantOf } from './time.mjs'

// T13-10 (addendum A1 §3-§4, D22): one AI-label source member per issue key. Jira matches labels case-insensitively,
// so AI labels are kept lowercase in canonical order; other labels are dropped, and of the reporter only whether it
// is the owner's account is kept.
const lowercaseLabelsOf = fields => (fields.labels ?? []).map(label => label.toLowerCase())

export function projectAiLabel(issue, definition) {
  const fields = issue.fields ?? {}
  const labels = lowercaseLabelsOf(fields)
  return { issueId: String(issue.id), key: issue.key, membership: 'member', reason: `matches-${definition.sourceId}-query`,
    signal: definition.signal, project: fields.project?.key ?? null, issuetype: fields.issuetype?.name ?? null,
    createdAt: utc8InstantOf(fields.created), aiLabels: AI_LABELS.filter(label => labels.includes(label)),
    reporterIsOwner: fields.reporter?.accountId === PERSONAL_ACCOUNT, q4Tracked: labels.includes(Q4_TRACKING_LABEL) }
}
