import { canonicalJson } from '../canonical-json.mjs'
import { sha256 } from '../sha256.mjs'
import { isOthersRow, scopeText } from '../biIntake/others.mjs'
import { rowHumanLookedIn } from '../view/attention.mjs'
import { scopeNotice } from './notice.mjs'

const disposition = (row) => row ? {
  verdict: row.scopeAssessment?.verdict ?? null,
  issueType: row.issueType ?? null,
  summary: scopeText(row.summary),
} : null

export const scopeDeltas = (previous, next, now) => {
  if (previous == null || next == null) return []
  const prior = new Map((previous.rows ?? []).map((row) => [row.issueKey, row]))
  return (next.rows ?? []).filter(isOthersRow).filter((row) => !rowHumanLookedIn(row)).flatMap((row) => {
    const from = disposition(prior.get(row.issueKey))
    const to = disposition(row)
    if (canonicalJson(from) === canonicalJson(to)) return []
    return [{ kind: 'attention-entry', issueKey: row.issueKey, material: true, at: now,
      actionId: sha256(canonicalJson({ kind: 'scope-notice', issueKey: row.issueKey, from, to })),
      notice: scopeNotice(row, next.jiraBaseUrl),
    }]
  })
}
