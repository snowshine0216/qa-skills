// The Action column and the card "Actions" row (SPEC-actions F3 "Where it shows"). Pure; every
// value escaped. A Jira key links to the Jira host and a PR to GitHub only; nothing else is linked.
// The indicators come from actions/indicators.mjs (case.indicators { ticket, fix, evidence }).
import { isGithubPr, isJiraKey } from '../../../../../lib/qa-review/index.mjs'
import { esc, hostSet, link } from './escape.mjs'

export const JIRA_BROWSE = 'https://strategyagile.atlassian.net/browse/'
const LINK_HOSTS = hostSet([JIRA_BROWSE, 'https://github.com/'])
const DASH = '—'

const TICKET_TEXT = Object.freeze({
  'pending-hand': 'pending hand check', 'awaiting-approval': 'awaiting approval', approved: 'approved', failed: 'failed',
})
const FIX_TEXT = Object.freeze({
  held: 'held — doubt', 'awaiting-approval': 'awaiting approval', 'proposal-only': 'proposals only', failed: 'failed', fixed: 'fixed',
})

const prNumber = (url) => String(url ?? '').match(/\/pull\/(\d+)$/)?.[1] ?? null
const prText = (ref) => (prNumber(ref) ? `draft PR #${prNumber(ref)}` : 'draft PR')
const fixApproved = (f) => (f.reason === 'plan-only' ? 'approved (plan-only)' : 'approved')
const ticketRef = (t) => (t.state === 'linked' ? `${t.ref} (linked)` : t.ref)

/** Short label of a ticket indicator, or null when not needed. */
export const ticketLabel = (t) => {
  if (!t || t.state === 'not-needed') return null
  return `ticket: ${['filed', 'linked'].includes(t.state) ? ticketRef(t) : TICKET_TEXT[t.state]}`
}

/** Short label of a fix indicator, or null when not needed. */
export const fixLabel = (f) => {
  if (!f || f.state === 'not-needed') return null
  if (f.state === 'draft-pr') return `fix: ${prText(f.ref)}`
  return `fix: ${f.state === 'approved' ? fixApproved(f) : FIX_TEXT[f.state]}`
}

const ticketHtml = (t) => {
  if (!['filed', 'linked'].includes(t.state) || !isJiraKey(t.ref)) return esc(ticketLabel(t))
  return `ticket: ${link(`${JIRA_BROWSE}${t.ref}`, t.ref, LINK_HOSTS)}${t.state === 'linked' ? ' (linked)' : ''}`
}

const fixHtml = (f) => (f.state === 'draft-pr' && isGithubPr(f.ref) ? `fix: ${link(f.ref, prText(f.ref), LINK_HOSTS)}` : esc(fixLabel(f)))

const withReason = (label, html, reason) => (reason && !label.endsWith(`(${reason})`) ? `${html} (${esc(reason)})` : html)

// [{ html, label, reason }] of the needed indicators of one case.
const partsOf = (ind) => [
  ...(ticketLabel(ind?.ticket) ? [{ html: ticketHtml(ind.ticket), label: ticketLabel(ind.ticket), reason: ind.ticket.reason }] : []),
  ...(fixLabel(ind?.fix) ? [{ html: fixHtml(ind.fix), label: fixLabel(ind.fix), reason: ind.fix.state === 'held' ? null : ind.fix.reason }] : []),
]

const hasParts = (x) => x.parts.length > 0

const perCase = (card, render, sep, keep = hasParts) => {
  const lines = card.cases.map((c) => ({ c, parts: partsOf(c.indicators) })).filter(keep)
  if (lines.length === 0) return DASH
  if (card.cases.length === 1) return render(lines[0])
  return lines.map((x) => `${esc(x.c.tcId)}: ${render(x)}`).join(sep)
}

/** The summary table's Action cell (HTML). */
export const actionCellHtml = (card) => perCase(card, (x) => x.parts.map((p) => p.html).join('; '), '; ')

export const approveCommand = (runFolder, caseId, kind) =>
  `bash skills/automation-review/scripts/run.sh approve --run ${runFolder ?? '<run folder>'} --case ${caseId} --for ${kind} --note "<owner words>"`

const AWAITING = Object.freeze([['ticket', 'jira'], ['fix', 'fix']])

const extrasOf = (kase, runFolder) => [
  ...(kase.indicators?.evidence ? [`Evidence: <code>${esc(kase.indicators.evidence)}</code>`] : []),
  ...AWAITING.filter(([key]) => kase.indicators?.[key]?.state === 'awaiting-approval')
    .map(([, kind]) => `Approve: <code>${esc(approveCommand(runFolder, kase.caseId, kind))}</code>`),
]

const labelsLine = (parts) => (parts.length === 0 ? DASH : parts.map((p) => withReason(p.label, p.html, p.reason)).join(' · '))
const rowLine = (runFolder) => (x) => [labelsLine(x.parts), ...extrasOf(x.c, runFolder)].join('<br>')
const hasPartsOrEvidence = (x) => hasParts(x) || Boolean(x.c.indicators?.evidence)

/** The card's "Actions" kv row: labels with reasons, the REPRO.md path, the approve command to copy. */
export const actionsRowHtml = (card, runFolder) => `<tr><th>Actions</th><td>${perCase(card, rowLine(runFolder), '<br>', hasPartsOrEvidence)}</td></tr>`
