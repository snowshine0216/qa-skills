// Which session-usage readings are spend (SPEC-verify-areview-cost §4.8 "USD", D1). Pure.
// A `priced` session (no reported total; tokens × the repo rate table) counts as USD spend wherever
// a `reported` one does, and is counted apart so the page can say how much of a total was priced.
export const USD_STATUSES = Object.freeze(['reported', 'priced'])
export const TOKEN_STATUSES = Object.freeze(['reported', 'priced', 'tokens-only'])

export const hasSessionUsd = (facts) => USD_STATUSES.includes(facts?.status) && Number.isFinite(facts.costUsd)
export const isPricedSession = (facts) => facts?.status === 'priced' && Number.isFinite(facts.costUsd)
