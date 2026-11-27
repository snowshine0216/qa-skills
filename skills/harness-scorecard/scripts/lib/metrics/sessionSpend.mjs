// Which session-usage readings are spend (SPEC-verify-areview-cost §4.8 "USD", D1). Pure. Kept for the backfill
// reconciliation (backfill/reconcile.mjs, skillSessions.mjs), which reads the stored (and retired) session rows.
// A `priced` session (no reported total; tokens × the repo rate table) counts as USD spend wherever a `reported` one does.
export const USD_STATUSES = Object.freeze(['reported', 'priced'])

export const hasSessionUsd = (facts) => USD_STATUSES.includes(facts?.status) && Number.isFinite(facts.costUsd)
