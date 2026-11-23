// The Automation fix tab's counts and episode list (SPEC-verify-areview-cost §4.3, D7). Pure. Rows are
// the fix rows of both origins (metrics/fix.mjs fixRows) already inside the page filter: direct
// qa-wdio-fix-jobs runs and automation-review fix folders; a retired Grok row is never one.
import { FIX_ORIGINS, fixOutcomeReason, fixRows, isProposalOnly, proposalReason } from '../metrics/fix.mjs'
import { prUrlOf } from './tcRows.mjs'

const prsOf = (row) => [...new Set([...(row.facts.prs ?? []), row.facts.pr].filter(Boolean))]
const isMerged = (row) => row.facts.step === 'merged'
const byOrigin = (rows, count) => Object.fromEntries(FIX_ORIGINS.map((o) => [o, count(rows.filter((r) => r.facts.origin === o))]))
const distinctPrs = (rows) => new Set(rows.flatMap(prsOf)).size

const proposalCount = (rows) => {
  const proposals = rows.filter(isProposalOnly)
  const reasons = proposals.map((r) => ({ tc: r.facts.tc, reason: proposalReason(r) })).filter((r) => r.reason)
  return { id: 'fix-proposal-only', value: proposals.length, parts: { withReason: reasons.length }, reasons }
}

// rows: ledger rows inside the page filter → the headline counts of the tab.
export const fixCounts = (rows) => {
  const fixes = fixRows(rows)
  return [
    { id: 'fixes-attempted', value: fixes.length, parts: byOrigin(fixes, (list) => list.length) },
    { id: 'fix-prs-opened', value: distinctPrs(fixes), parts: byOrigin(fixes, distinctPrs) },
    { id: 'fixes-merged', value: fixes.filter(isMerged).length, parts: byOrigin(fixes, (list) => list.filter(isMerged).length) },
    proposalCount(fixes),
  ]
}

// An automation-review fix's ending (draft-pr | failed | proposal-only | open); a direct run's
// task-end disposition when it recorded one.
const endingOf = (row) => (row.facts.origin === 'areview' ? row.facts.disposition ?? 'open' : row.facts.disposition ?? null)

// The PR as a link with its days and the outcome in words: the same text as the fix.success unit's Why.
const episode = (row) => ({
  rowId: row.id, origin: row.facts.origin, tc: row.facts.tc, job: row.job ?? null, date: row.date, ending: endingOf(row),
  step: row.facts.step ?? null, pr: row.facts.pr ?? null, prUrl: prUrlOf(row.facts.pr), prSource: row.facts.prSource ?? null,
  prState: row.facts.prState ?? null, prOpenedAt: row.facts.prOpenedAt ?? null, mergedAt: row.facts.mergedAt ?? null,
  outcome: row.facts.outcome ?? null, outcomeText: fixOutcomeReason(row)?.text ?? null,
  proposalReason: isProposalOnly(row) ? proposalReason(row) : null,
})

const newestFirst = (a, b) => b.date.localeCompare(a.date) || a.rowId.localeCompare(b.rowId)

// rows: ledger rows inside the page filter → one entry per fix episode, newest first.
export const fixEpisodes = (rows) => fixRows(rows).map(episode).sort(newestFirst)
