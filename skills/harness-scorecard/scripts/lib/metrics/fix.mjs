// Fix metrics `fix.*` over both fix origins (SPEC-verify-areview-cost §4.3, D7, D8): 'direct'
// (qa-wdio-fix-jobs runs) and 'areview' (automation-review fix folders). `fixdirect.*` is retired; the
// Grok Fix Bot's rows are never read. Breakdown dimension `origin` (dims.mjs).
// One fix row = one fix episode for one TC (id fix:<origin>:<tc>:<episode start>). facts.outcome:
//   green | refailed | abandoned | pending-window (merged < 14 days) | open (still in progress)
// automation-review endings (facts.disposition): draft-pr follows its PR like any fix; failed is settled
// abandoned (settle/fixOutcome.mjs); proposal-only is left out of fix.success and counted apart (D7),
// and, having produced no code, out of fix.precision, fix.false-fix and fix.unauthorized.
import { catalogEntry } from './catalog.mjs'
import { buildResult } from './result.mjs'
import { byLane, unit } from './joins.mjs'
import { OUTSIDE, answerReason, quoted } from './unitReasons.mjs'

export const FIX_ORIGINS = Object.freeze(['direct', 'areview'])
const MERGED = ['green', 'refailed', 'pending-window']

// The owner's answer to "Why was this fix only a proposal?" (queue/proposalItems.mjs).
export const PROPOSAL_REASON_FIELD = 'facts.proposalReasonGiven'
export const isProposalOnly = (row) => row.facts.origin === 'areview' && row.facts.disposition === 'proposal-only'
export const proposalReason = (row) => answerReason(row, [PROPOSAL_REASON_FIELD])

// A PR with an unapproved risky change is unauthorized; one whose approvals are unknown is pending.
const unauthorizedHit = (risky = []) => (risky.some((r) => r.approved === false) ? true : risky.some((r) => r.approved == null) ? null : false)

const successHit = (outcome) => (outcome === 'green' ? true : outcome === 'refailed' || outcome === 'abandoned' ? false : null)
const mergedHit = (outcome, bad) => (outcome === 'pending-window' ? null : (outcome === 'refailed') === bad)

const proposalUnit = (f) => unit(f, OUTSIDE, null, {
  code: 'PROPOSAL_ONLY', text: `the fix ended as a proposal only, left out${quoted(proposalReason(f))}`,
})
const successUnit = (f) => (isProposalOnly(f) ? proposalUnit(f) : unit(f, successHit(f.facts.outcome)))

// A proposal-only fix produced no code (D7): it is never a merged fix or a PR with risky changes.
const withCode = (fixes) => fixes.filter((f) => !isProposalOnly(f))
const mergedFixes = (fixes) => withCode(fixes).filter((f) => MERGED.includes(f.facts.outcome))

const UNITS = Object.freeze({
  success: (fixes) => fixes.filter((f) => !f.facts.bounced).map(successUnit),
  precision: (fixes) => mergedFixes(fixes).map((f) => unit(f, mergedHit(f.facts.outcome, false))),
  'false-fix': (fixes) => mergedFixes(fixes).map((f) => unit(f, mergedHit(f.facts.outcome, true))),
  unauthorized: (fixes) => withCode(fixes).filter((f) => f.facts.pr != null).map((f) => unit(f, unauthorizedHit(f.facts.risky ?? []))),
})

// The fix rows of both origins (a retired Grok row has origin 'grok' and is never one).
export const fixRows = (rows) => byLane(rows, 'fix').filter((f) => FIX_ORIGINS.includes(f.facts.origin))

const inFilter = (ctx) => (u) => !ctx.unitFilter || ctx.unitFilter(u.row)

const metric = (name) => (rows, ctx) => {
  const all = UNITS[name](fixRows(rows))
  const units = all.filter((u) => u.hit !== OUTSIDE)
  const leftOut = all.filter((u) => u.hit === OUTSIDE)
  if (name !== 'success') return buildResult(catalogEntry(`fix.${name}`), units, ctx)
  return { ...buildResult(catalogEntry('fix.success'), units, ctx, leftOut), proposalOnly: leftOut.filter(inFilter(ctx)).length }
}

export const FIX_METRICS = Object.freeze(Object.fromEntries(Object.keys(UNITS).map((name) => [`fix.${name}`, metric(name)])))
