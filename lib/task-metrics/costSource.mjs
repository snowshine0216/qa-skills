// costSourceOf: a record's llm_cost_source from its attempts (SPEC-contract-ext C1). Pure.
// One unpriced attempt makes the record unavailable; otherwise the weakest source wins:
// reported (runtime-reported) over backfill (the scorecard ledger) over transcript. An attempt
// that names no source is a transcript attempt.
const RANK = Object.freeze(['transcript', 'backfill', 'reported', 'unavailable'])

const sourceOfAttempt = (a) => (a.llm_cost_usd === null ? 'unavailable' : (a.cost_source ?? 'transcript'))

export const costSourceOf = (attempts) => attempts.map(sourceOfAttempt)
  .reduce((worst, s) => (RANK.indexOf(s) > RANK.indexOf(worst) ? s : worst), 'transcript')
