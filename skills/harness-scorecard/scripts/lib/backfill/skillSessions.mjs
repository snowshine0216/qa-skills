// A skill's view of its session-usage rows (Fix-E). Pure. Since T37 the per-skill cost columns read task
// metrics (metrics/cost.mjs); this view lives here only for the backfill reconciliation (reconcile.mjs).
// A session with run-cost rows of the skill counts what sessionSplit.mjs pays a function made of that
// skill alone: the totals of the skill's runs plus each part wholly its own (a shared overlap group,
// a not-recorded run), never the rest of the session. So its costUsd, tokens and activeMs are
// replaced by the split's, and a priced split reads as a priced session. Sessions with no run-cost
// row of the skill, no readable transcript, or parts that do not reconcile keep their session
// totals. Only the amounts move, never who is in the population.
import { FUNCTIONS, runSkillsOf } from '../metrics/functions.mjs'
import { runCostBySession, runRowsOf, splitSession } from './sessionSplit.mjs'
import { USD_STATUSES } from './sessionSpend.mjs'

// Every function's run skills: a run-cost row of a skill none owns is listed, never dropped.
export const ownedRunSkills = (functions = FUNCTIONS) => new Set(functions.flatMap((f) => [...runSkillsOf(f)]))

const statusOf = (facts, split) => {
  if (split.costUsd === null) return facts.status
  if (split.priced) return 'priced'
  return USD_STATUSES.includes(facts.status) ? facts.status : 'priced'
}

const withSplit = (session, split) => (split === null ? session : {
  ...session,
  facts: {
    ...session.facts,
    status: statusOf(session.facts, split), costUsd: split.costUsd, tokens: split.tokens, activeMs: split.activeMs,
    skillSplit: { runs: split.runs, sessionCostUsd: session.facts.costUsd ?? null, outsideUsd: split.outsideUsd },
  },
})

// rows: ledger rows; runSkill: the skill's stamp skill → its session-usage rows, split where they can be.
export const skillSessionRows = (rows, runSkill, owned = ownedRunSkills()) => {
  const bySession = runCostBySession(rows)
  const own = new Set([runSkill])
  return rows
    .filter((r) => r.lane === 'session-usage')
    .map((s) => withSplit(s, splitSession({ runRows: runRowsOf(bySession, s), own, owned })))
}
