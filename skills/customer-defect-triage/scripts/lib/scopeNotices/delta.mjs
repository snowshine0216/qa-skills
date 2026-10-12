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

const noticeKeys = (queue) => new Set(
  (queue?.items ?? []).flatMap((item) => typeof item?.issueKey === 'string' ? [item.issueKey] : []),
)

const scopeDelta = (row, from, to, now, jiraBaseUrl) => ({
  kind: 'attention-entry', issueKey: row.issueKey, material: true, at: now,
  actionId: sha256(canonicalJson({ kind: 'scope-notice', issueKey: row.issueKey, from, to })),
  notice: scopeNotice(row, jiraBaseUrl),
})

const suppressUnchanged = (same, queue, noticed, issueKey) =>
  same && (queue == null || noticed.has(issueKey))

export const scopeDeltas = (previous, next, now, queue = null) => {
  if (previous == null || next == null) return []
  const prior = new Map((previous.rows ?? []).map((row) => [row.issueKey, row]))
  const noticed = noticeKeys(queue)
  return (next.rows ?? []).filter(isOthersRow).filter((row) => !rowHumanLookedIn(row)).flatMap((row) => {
    const from = disposition(prior.get(row.issueKey))
    const to = disposition(row)
    if (suppressUnchanged(canonicalJson(from) === canonicalJson(to), queue, noticed, row.issueKey)) return []
    return [scopeDelta(row, from, to, now, next.jiraBaseUrl)]
  })
}
