import { canonicalJson } from '../canonical-json.mjs'
import { sha256 } from '../sha256.mjs'
import { isOthersRow, othersRow, scopeText } from '../biIntake/others.mjs'

const disposition = (row) => row ? {
  verdict: row.scopeAssessment?.verdict, reason: row.scopeAssessment?.reason,
  managedProject: row.scopeAssessment?.managedProject,
  policyVersion: row.scopeAssessment?.policyVersion,
  evidenceRefs: [...(row.scopeAssessment?.evidenceRefs ?? [])].toSorted(),
  issueType: row.issueType, customerIssueKind: row.customerIssueKind, summary: scopeText(row.summary),
} : null

export const scopeDeltas = (previous, next, now) => {
  if (previous == null || next == null) return []
  const prior = new Map((previous.rows ?? []).map((row) => [row.issueKey, row]))
  return (next.rows ?? []).filter(isOthersRow).flatMap((row) => {
    const from = disposition(prior.get(row.issueKey))
    const to = disposition(row)
    if (canonicalJson(from) === canonicalJson(to)) return []
    return [{ kind: 'attention-entry', issueKey: row.issueKey, material: true, at: now,
      actionId: sha256(canonicalJson({ kind: 'scope-notice', issueKey: row.issueKey,
        sourceRevision: row.sourceRevision ?? row.scopeAssessment.sourceRevision, from, to })),
      notice: othersRow(row, next.jiraBaseUrl),
    }]
  })
}
