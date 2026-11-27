// Cost and time of adopted skills from `task-metric` rows (SPEC D6, criterion 5). Pure.
// A descriptor says which records a function reads and which part of each is its own:
//   skill     the record's skill (facts.skill)
//   types     the task types read (null = every type)
//   attempts  which attempts of a record pay it: 'all', 'hand' (kind starts with `hand`: a hand check and
//             its retry), 'file' (kind starts with `file`), 'review' (every attempt that is neither)
//   elapsed   'attempts' = the time of those attempts; 'review_run' = the review_run record's own elapsed time
// A record counts for a descriptor when it is of its skill and types and has at least one paying attempt.
// A cost share is unknown (null), never 0, when one of its attempts has no cost.
const HAND = /^hand/
const FILE = /^file/
const KINDS = Object.freeze({
  all: () => true,
  hand: (kind) => HAND.test(kind),
  file: (kind) => FILE.test(kind),
  review: (kind) => !HAND.test(kind) && !FILE.test(kind),
})

const REVIEW_TYPES = Object.freeze(['failure_triage', 'review_run'])

// The function-level descriptors, by cost key (costSkills.mjs) and by function id (functions.mjs).
export const TASK_SOURCES = Object.freeze({
  areview: { skill: 'automation-review', types: REVIEW_TYPES, attempts: 'review', elapsed: 'review_run' },
  areviewhand: { skill: 'automation-review', types: REVIEW_TYPES, attempts: 'hand', elapsed: 'attempts' },
  areviewfile: { skill: 'automation-review', types: REVIEW_TYPES, attempts: 'file', elapsed: 'attempts' },
  fixareview: { skill: 'automation-review', types: ['script_fix'], attempts: 'all', elapsed: 'attempts' },
  verify: { skill: 'defect-verify', types: null, attempts: 'all', elapsed: 'attempts' },
})

// New feature test (X7b): qa-test-explore has no cost key (no cost.*:explore family); its explore_run records add to
// the function's sessions, as Automation fix's script_fix records do (MIXED_TOTAL_FUNCTIONS, totals.mjs).
export const FUNCTION_TASK_SOURCES = Object.freeze({
  'automation-review': { skill: 'automation-review', types: REVIEW_TYPES, attempts: 'all', elapsed: 'review_run' },
  'automation-fix': TASK_SOURCES.fixareview,
  'defect-verify': TASK_SOURCES.verify,
  'new-feature-test': { skill: 'qa-test-explore', types: ['explore_run'], attempts: 'all', elapsed: 'attempts' },
})

// The functions whose totals are their sessions plus their task-metric records; the rest read only one of the two.
export const MIXED_TOTAL_FUNCTIONS = Object.freeze(['automation-fix', 'new-feature-test'])

const sum = (values) => values.reduce((total, v) => total + v, 0)

const payingAttempts = (source, row) => row.facts.attempts.filter((a) => KINDS[source.attempts](a.kind ?? ''))

const elapsedOf = (source, row, paying) => {
  if (source.elapsed === 'review_run') return row.facts.taskType === 'review_run' ? row.facts.elapsedSeconds : 0
  return sum(paying.map((a) => a.elapsed_seconds ?? 0))
}

const shareOf = (source, row) => {
  const paying = payingAttempts(source, row)
  const known = paying.every((a) => Number.isFinite(a.llm_cost_usd))
  return { row, runId: row.facts.runId, costUsd: known ? sum(paying.map((a) => a.llm_cost_usd)) : null, elapsedSeconds: elapsedOf(source, row, paying), paying: paying.length }
}

const isOf = (source) => (row) => row.lane === 'task-metric' && row.facts?.skill === source.skill
  && (source.types === null || source.types.includes(row.facts.taskType))

/** rows: ledger rows; keep: the row filter → the shares of the records that pay this source. */
export const taskShares = (source, rows, keep = () => true) =>
  rows.filter(isOf(source)).filter(keep).map((row) => shareOf(source, row)).filter((s) => s.paying > 0)

/** shares → the totals the cost and time metrics divide. */
export const taskTotals = (shares) => {
  const costed = shares.filter((s) => s.costUsd !== null)
  return {
    shares, runs: new Set(shares.map((s) => s.runId)).size, costUsd: sum(costed.map((s) => s.costUsd)),
    elapsedSeconds: sum(shares.map((s) => s.elapsedSeconds)), costCoverage: { k: costed.length, n: shares.length },
  }
}

/** shares → metric units: hit = the share's cost is known (cost.coverage's rate). */
export const taskUnits = (shares) => shares.map((s) => ({ rowId: s.row.id, hit: s.costUsd !== null, corrected: false, source: s.row.source, row: s.row }))
