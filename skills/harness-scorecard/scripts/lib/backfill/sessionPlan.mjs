// One session's contribution to each run it was stamped on (design-backfill.md T34, sources 2-5). Pure.
// A session with a usable run-cost summary (transcript found, reconciled) is split: a traced run row pays
// totals.usd (run-cost), a run's notRecorded.byRun share pays the rest of its window (session; a measured
// 0 stays 0), and each one-skill shared group with usd > 0 becomes a shared_session unit its runs link to.
// Otherwise the whole session row pays one run (session), or several runs as one unit (shared); no usd
// (Codex tokens-only) is unavailable with the tokens kept. Rest of session, reported − priced and any
// cross-skill part are excluded: they go into no record.
import { finiteOrNull, sessionPartsOf, tokenSum } from './sessionParts.mjs'
import { finishUnits, unitSkill } from './units.mjs'

const TRACED = new Set(['trace', 'cost-report'])
const EPSILON = 1e-6

const usableSummary = (row) => row.facts.session?.transcriptFound === true && row.facts.session?.reconciled !== false
const isTraced = (row) => TRACED.has(row.facts.stepsFrom) && Number.isFinite(row.facts.totals?.usd) && usableSummary(row)

const unavailable = (from, problem = null) => ({ source: 'unavailable', usd: null, tokens: null, from, shared: null, steps: null, problem })

const stepOf = (step) => ({
  name: step.name, status: step.status, usd: finiteOrNull(step.usd), tokens: tokenSum(step.tokens),
  aiMs: finiteOrNull(step.aiMs), wallMs: finiteOrNull(step.wallMs),
})

const runCostShare = (row) => ({
  source: 'run-cost', usd: row.facts.totals.usd, tokens: tokenSum(row.facts.totals.tokens), from: row.id, shared: null,
  steps: (row.facts.steps ?? []).filter((s) => s.status !== 'shared').map(stepOf), problem: null,
})

const excludedOf = (ctx, kind, usd) => ({ runtime: ctx.runtime, sessionId: ctx.sessionId, kind, usd })

const splitShare = ({ ctx, parts, units, crossRuns, summaryRow }, runDir) => {
  const own = ctx.rcRows.find((r) => r.facts.runDir === runDir)
  if (own && isTraced(own)) return runCostShare(own)
  const byRun = parts.byRun.get(runDir)
  const unit = units.find((u) => u.runDirs.includes(runDir))
  const from = own?.id ?? summaryRow.id
  if (!byRun && !unit) return unavailable(from, crossRuns.has(runDir) ? 'CROSS_SKILL' : 'NOT_IN_SESSION_PARTS')
  if (byRun && byRun.usd === null) return unavailable(from)
  return { source: unit ? 'shared' : 'session', usd: byRun?.usd ?? 0, tokens: byRun?.tokens ?? 0, from, shared: unit?.taskId ?? null, steps: null, problem: null }
}

const splitExcluded = (ctx, parts, cross) => {
  const reported = finiteOrNull(ctx.su?.facts.costUsd)
  const gap = reported !== null && parts.priced !== null ? reported - parts.priced : 0
  return [
    ...(parts.rest > 0 ? [excludedOf(ctx, 'rest-of-session', parts.rest)] : []),
    ...(Math.abs(gap) > EPSILON ? [excludedOf(ctx, 'reported-minus-priced', gap)] : []),
    ...cross.map((g) => excludedOf(ctx, 'cross-skill', g.usd)),
  ]
}

const splitPlan = (ctx, summaryRow) => {
  const parts = sessionPartsOf(summaryRow.facts.session)
  const touching = parts.groups.filter((g) => g.usd > 0 && g.runs.some((d) => ctx.inputRunDirs.has(d)))
  const cross = touching.filter((g) => unitSkill(g.runs, ctx.skillOf) === null)
  const hostRow = (g) => ctx.rcRows.find((r) => r.facts.runDir === [...g.runs].sort()[0]) ?? summaryRow
  const units = finishUnits(touching.filter((g) => !cross.includes(g))
    .map((g) => ({ part: g.id, runDirs: g.runs, usd: g.usd, tokens: g.tokens, from: hostRow(g).id })), ctx)
  const env = { ctx, parts, units, crossRuns: new Set(cross.flatMap((g) => g.runs)), summaryRow }
  return {
    perRun: new Map(ctx.stampRuns.map((r) => [r.runDir, splitShare(env, r.runDir)])),
    units, excluded: splitExcluded(ctx, parts, cross),
  }
}

const sameShare = (ctx, share) => ({ perRun: new Map(ctx.stampRuns.map((r) => [r.runDir, share])), units: [], excluded: [] })

const multiRunPlan = (ctx, paid, { usd, tokens, from }) => {
  if (unitSkill(paid, ctx.skillOf) === null) return { ...sameShare(ctx, unavailable(from, 'CROSS_SKILL')), excluded: [excludedOf(ctx, 'cross-skill', usd)] }
  const [unit] = finishUnits([{ part: 'session', runDirs: paid, usd, tokens, from }], ctx)
  const link = usd === null
    ? { ...unavailable(from), shared: unit.taskId }
    : { source: 'shared', usd: 0, tokens: 0, from, shared: unit.taskId, steps: null, problem: null }
  return { ...sameShare(ctx, link), units: [unit] }
}

const wholePlan = (ctx) => {
  if (!ctx.su) return sameShare(ctx, unavailable(null, 'NO_LEDGER_ROW'))
  const whole = { usd: finiteOrNull(ctx.su.facts.costUsd), tokens: tokenSum(ctx.su.facts.tokens), from: ctx.su.id }
  const paid = [...new Set([...(ctx.su.facts.runs ?? []).map((r) => r.runDir), ...ctx.stampRuns.map((r) => r.runDir)])]
  if (paid.length > 1) return multiRunPlan(ctx, paid, whole)
  if (whole.usd === null) return sameShare(ctx, { ...unavailable(whole.from), tokens: whole.tokens })
  return sameShare(ctx, { source: 'session', ...whole, shared: null, steps: null, problem: null })
}

/** ctx { runtime, sessionId, su, rcRows, stampRuns, skillOf, inputRunDirs } → { perRun: Map runDir → share, units, excluded }. */
export const sessionPlan = (ctx) => {
  const summaryRow = ctx.rcRows.find(usableSummary)
  return summaryRow ? splitPlan(ctx, summaryRow) : wholePlan(ctx)
}
