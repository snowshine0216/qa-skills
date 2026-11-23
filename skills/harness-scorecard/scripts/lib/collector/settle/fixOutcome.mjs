// Settle: each fix row's outcome from its PR (GitHub) and the later daily runs. Pure.
// green = merged ≥ 14 days ago, no failure of the TC, no revert and no repeat fix within 14 days
// after merge; refailed otherwise (owner rule 2026-11-14: a repeat fix within 14 days = failed);
// pending-window = merged < 14 days ago; abandoned = closed unmerged, stopped without code, or
// stalled: no PR and no activity (episode date or latest attempt) for 14 days (owner 2026-11-15).
// automation-review endings (SPEC-verify-areview-cost §4.3): failed with no PR is abandoned at once;
// draft-pr follows its PR, and an unmerged draft with no activity (episode, attempt or PR opened) for
// 14 days is abandoned like a fix with no PR. proposal-only with no PR keeps outcome 'proposal-only'
// however old: it is left out of fix.success (D7), so it never turns abandoned, and it produced no
// code, so it never joins a PR by TC. The TC join never takes a PR another fix row holds.
// Why (SPEC-areview-metric-fixes ask 5): facts.outcomeWhy { code, date } — failed-again (first TC
// failure), repeat-fix (later fix row), reverted, second-pr (latest merge), closed-unmerged (closed),
// stopped-without-code, stalled and open (last activity), merged-window (merge + 14 days); null for
// green or proposal-only (set every time, so a re-settled row drops a stale why). facts.prOpenedAt is the PR's created day, next to mergedAt.
import { normalizePr } from './fixDirect.mjs'
import { isProposalOnly } from '../../metrics/fix.mjs'

const WINDOW_DAYS = 14
const PR_JOIN_DAYS = 30
const NO_CODE = ['no-code', 'no-pr']
const day = (iso) => (iso ? String(iso).slice(0, 10) : null)
const after = (from, to) => (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000
const within = (from, to, max) => { const d = after(from, to); return d > 0 && d <= max }

const firstFailureAfter = (failuresByTc, tc, merged) => (failuresByTc.get(tc) ?? []).filter((date) => within(merged, date, WINDOW_DAYS)).sort()[0] ?? null
const repeatFixAfter = (fixesByTc, row, merged) => (fixesByTc.get(row.facts.tc) ?? [])
  .filter((f) => f.id !== row.id && within(merged, f.date, WINDOW_DAYS)).map((f) => f.date).sort()[0] ?? null
const mergedDays = (row, prs) => (row.facts.prs ?? []).map((p) => day(prs.get(normalizePr(p))?.mergedAt)).filter(Boolean).sort()
const plusDays = (iso, n) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10)

// An ending: the outcome and why (facts.outcomeWhy { code, date }, null for green and proposal-only).
const ending = (outcome, code = null, date = null) => ({ outcome, why: code ? { code, date } : null })

const refailedWhy = (row, pr, ctx, merged) => {
  if (pr.reverted) return ending('refailed', 'reverted')
  const mergedOn = mergedDays(row, ctx.prs)
  if (mergedOn.length > 1) return ending('refailed', 'second-pr', mergedOn.at(-1))
  const failed = firstFailureAfter(ctx.failuresByTc, row.facts.tc, merged)
  if (failed) return ending('refailed', 'failed-again', failed)
  const repeat = repeatFixAfter(ctx.fixesByTc, row, merged)
  return repeat ? ending('refailed', 'repeat-fix', repeat) : null
}

const mergedOutcome = (row, pr, ctx) => {
  const merged = day(pr.mergedAt)
  const refailed = refailedWhy(row, pr, ctx, merged)
  if (refailed) return refailed
  return after(merged, ctx.asOf) < WINDOW_DAYS ? ending('pending-window', 'merged-window', plusDays(merged, WINDOW_DAYS)) : ending('green')
}

const isAreview = (row) => row.facts.origin === 'areview'
const stoppedWithoutCode = (row) => NO_CODE.includes(row.facts.disposition) || (isAreview(row) && row.facts.disposition === 'failed')
const isOpenDraft = (row, pr) => isAreview(row) && row.facts.disposition === 'draft-pr' && !pr.mergedAt && pr.state !== 'CLOSED'

const lastActivity = (row, pr = null) => [row.date, ...(row.facts.attempts ?? []), day(pr?.createdAt)].filter(Boolean).sort().at(-1)
const isStalled = (row, pr, asOf) => (pr ? isOpenDraft(row, pr) : true) && after(lastActivity(row, pr), asOf) >= WINDOW_DAYS

const unmergedOutcome = (row, pr, ctx) => {
  if (pr?.state === 'CLOSED') return ending('abandoned', 'closed-unmerged', day(pr.closedAt))
  if (!pr && stoppedWithoutCode(row)) return ending('abandoned', 'stopped-without-code')
  if (isStalled(row, pr, ctx.asOf)) return ending('abandoned', 'stalled', lastActivity(row, pr))
  return ending('open', 'open', lastActivity(row, pr))
}

const outcomeOf = (row, pr, ctx) => {
  if (!pr && isProposalOnly(row)) return ending('proposal-only')
  return pr?.mergedAt ? mergedOutcome(row, pr, ctx) : unmergedOutcome(row, pr, ctx)
}

// PR key → the ids of the fix rows that hold it (pr / prs: recorded, or matched by fixPrs.mjs).
const claimsOf = (fixes) => fixes.reduce((m, r) => [r.facts.pr, ...(r.facts.prs ?? [])].map(normalizePr).filter(Boolean)
  .reduce((acc, key) => new Map(acc).set(key, [...(acc.get(key) ?? []), r.id]), m), new Map())
const claimedByOther = (claims, row) => (p) => (claims.get(`${p.repo}#${p.number}`) ?? []).some((id) => id !== row.id)

const inJoinWindow = (row) => (p) => after(row.date, day(p.createdAt)) >= 0 && after(row.date, day(p.createdAt)) <= PR_JOIN_DAYS

// A row without a PR id takes the earliest PR whose TCs name it, opened within 30 days of the start,
// that no other fix row holds. A proposal-only row produced no code (D7), so it joins none.
const prByTc = (row, ctx) => {
  if (isProposalOnly(row)) return null
  const taken = claimedByOther(ctx.claims, row)
  return ctx.prList.filter((p) => (p.tcs ?? []).includes(row.facts.tc) && inJoinWindow(row)(p) && !taken(p))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0] ?? null
}

// The PR diff's risky flags join the row. Approval: the PR's ai-qa block, else the row's own
// approval record, else unknown (null → pending, review queue).
const riskyWithPr = (rowRisky = [], pr) => {
  if (!pr) return rowRisky
  const fromBlock = new Map((pr.aiQa?.risky ?? []).map((r) => [r.flag, r.approved]))
  const fromRow = new Map(rowRisky.map((r) => [r.flag, r.approved]))
  const flags = [...new Set([...rowRisky.map((r) => r.flag), ...(pr.risky ?? [])])].sort()
  return flags.map((flag) => ({ flag, approved: fromBlock.get(flag) ?? fromRow.get(flag) ?? null }))
}

const settleOne = (row, ctx) => {
  const own = ctx.prs.get(normalizePr(row.facts.pr)) ?? null
  const joined = own ? null : prByTc(row, ctx)
  const pr = own ?? joined
  const prFacts = pr ? { pr: `${pr.repo}#${pr.number}`, prState: pr.state, prOpenedAt: day(pr.createdAt), mergedAt: day(pr.mergedAt), ...(joined ? { prJoinedBy: 'tc' } : {}) } : {}
  const step = pr?.mergedAt ? 'merged' : row.facts.step
  const stalled = isStalled(row, pr, ctx.asOf) && !stoppedWithoutCode(row) && !isProposalOnly(row)
  const { outcome, why } = outcomeOf(row, pr, ctx)
  return { ...row, facts: { ...row.facts, ...prFacts, step, risky: riskyWithPr(row.facts.risky, pr), outcome, outcomeWhy: why, ...(stalled ? { stalled: true } : {}) } }
}

const groupDates = (rows) => rows.reduce((m, r) => new Map(m).set(r.facts.tc, [...(m.get(r.facts.tc) ?? []), r.date]), new Map())
const groupRows = (rows) => rows.reduce((m, r) => new Map(m).set(r.facts.tc, [...(m.get(r.facts.tc) ?? []), r]), new Map())

// prs: Map "owner/repo#n" → PR record from the GitHub reader.
export const settleFixOutcomes = (rows, prs, asOf) => {
  const fixes = rows.filter((r) => r.lane === 'fix' && r.facts.origin !== 'fixjobs')
  const ctx = {
    prs, prList: [...prs.values()], asOf, claims: claimsOf(fixes),
    failuresByTc: groupDates(rows.filter((r) => r.lane === 'pipeline-tc')),
    fixesByTc: groupRows(fixes),
  }
  return rows.map((r) => (fixes.includes(r) ? settleOne(r, ctx) : r))
}
