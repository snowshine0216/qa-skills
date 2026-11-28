// Cost and time of adopted skills from `task-metric` rows (SPEC D6, criterion 5). Pure.
// A descriptor says which records a function reads and which part of each is its own:
//   skill     the record's skill (facts.skill)
//   types     the task types read (null = every type)
//   attempts  which attempts of a record pay it: 'all', 'hand' (kind starts with `hand`: a hand check and
//             its retry), 'file' (kind starts with `file`), 'review' (every attempt that is neither)
//   elapsed   'attempts' = the time of those attempts; 'review_run' takes that time only from run-level records
// A record counts for a descriptor when it is of its skill and types and has at least one paying attempt.
// A cost share is unknown (null), never 0, when one of its attempts has no cost. elapsed is the wall time.
// AI time and tokens come from record steps. A stage gets its own steps when each step lines up with
// a named attempt. Other step lists belong to the whole record.
import { stepTotal } from './recordSteps.mjs'

const HAND = /^hand/
const FILE = /^file/
const KINDS = Object.freeze({
  all: () => true,
  hand: (kind) => HAND.test(kind),
  file: (kind) => FILE.test(kind),
  review: (kind) => !HAND.test(kind) && !FILE.test(kind),
})

const REVIEW_TYPES = Object.freeze(['failure_triage', 'review_run'])

// Every task type of a skill that owns its whole output: its one run type (plan_round, test_run, wdio_author_run,
// wdio_fix_run) and the backfill's shared_session, which alone carries a shared session's cost (its runs' link
// attempts are usd 0), so each record is read once. A record's elapsed_seconds is the sum of its attempts.
const wholeSkill = (skill) => Object.freeze({ skill, types: null, attempts: 'all', elapsed: 'attempts' })

// The descriptors by cost key (costSkills.mjs).
export const TASK_SOURCES = Object.freeze({
  areview: { skill: 'automation-review', types: REVIEW_TYPES, attempts: 'review', elapsed: 'review_run' },
  areviewhand: { skill: 'automation-review', types: REVIEW_TYPES, attempts: 'hand', elapsed: 'attempts' },
  areviewfile: { skill: 'automation-review', types: REVIEW_TYPES, attempts: 'file', elapsed: 'attempts' },
  fixareview: { skill: 'automation-review', types: ['script_fix'], attempts: 'all', elapsed: 'attempts' },
  // qa-wdio-fix-jobs writes no record in an automation-review fix folder (its caseFolder.mjs skips a --case
  // run), so fixdirect and fixareview never read the same record.
  fixdirect: wholeSkill('qa-wdio-fix-jobs'),
  plan: wholeSkill('qa-test-plan'),
  run: wholeSkill('qa-test-run'),
  author: wholeSkill('qa-wdio-author'),
  verify: wholeSkill('defect-verify'),
})

// qa-test-explore's explore_run records (X7b): every attempt; elapsed = the sum of the attempts.
const EXPLORE_SOURCE = Object.freeze({ skill: 'qa-test-explore', types: ['explore_run'], attempts: 'all', elapsed: 'attempts' })

// The descriptors by function id (functions.mjs): a function's records are the union of its descriptors'. New feature
// test also reads the qa-test-explore explore_run records (X7b): qa-test-explore has no cost key (no cost.*:explore family).
export const FUNCTION_TASK_SOURCES = Object.freeze({
  'automation-review': [{ skill: 'automation-review', types: REVIEW_TYPES, attempts: 'all', elapsed: 'review_run' }],
  'automation-fix': [TASK_SOURCES.fixareview, TASK_SOURCES.fixdirect],
  'defect-verify': [TASK_SOURCES.verify],
  'new-feature-test': [TASK_SOURCES.plan, TASK_SOURCES.run, TASK_SOURCES.author, EXPLORE_SOURCE],
})

const sum = (values) => values.reduce((total, v) => total + v, 0)

/** source, row → the attempts of the record that pay this source. */
export const payingAttempts = (source, row) => row.facts.attempts.filter((a) => KINDS[source.attempts](a.kind ?? ''))

const elapsedOf = (source, row, paying) => {
  if (source.elapsed === 'review_run') {
    if (row.facts.taskType !== 'review_run') return 0
    if (paying.length === row.facts.attempts.length) return row.facts.elapsedSeconds
  }
  return sum(paying.map((a) => a.elapsed_seconds ?? 0))
}

const stepsOf = ({ attempts, steps }, source, whole) => {
  if (whole) return steps
  if (steps?.length !== attempts.length || !steps.every((step, i) => step.name === attempts[i].kind)) return null
  return steps.filter((step) => KINDS[source.attempts](step.name))
}

const shareOf = (source, row) => {
  const paying = payingAttempts(source, row)
  const known = paying.every((a) => Number.isFinite(a.llm_cost_usd))
  const whole = paying.length === row.facts.attempts.length
  const steps = stepsOf(row.facts, source, whole)
  return {
    row, runId: row.facts.runId, costUsd: known ? sum(paying.map((a) => a.llm_cost_usd)) : null, elapsedSeconds: elapsedOf(source, row, paying),
    aiSeconds: stepTotal(steps, 'ai_seconds'), tokens: stepTotal(steps, 'tokens'), paying: paying.length, whole, steps,
  }
}

const isOf = (source) => (row) => row.lane === 'task-metric' && row.facts?.skill === source.skill
  && (source.types === null || source.types.includes(row.facts.taskType))

/** rows: ledger rows; keep: the row filter → the shares of the records that pay this source. */
export const taskShares = (source, rows, keep = () => true) =>
  rows.filter(isOf(source)).filter(keep).map((row) => shareOf(source, row)).filter((s) => s.paying > 0)

// The known part of a share field: its sum and how many shares know it.
const knownPart = (shares, field) => {
  const known = shares.filter((s) => s[field] !== null)
  return { amount: sum(known.map((s) => s[field])), coverage: { k: known.length, n: shares.length } }
}

/** shares → the totals the cost, time and token metrics divide; each unknown lowers its own coverage. */
export const taskTotals = (shares) => {
  const [cost, ai, tokens] = ['costUsd', 'aiSeconds', 'tokens'].map((field) => knownPart(shares, field))
  return {
    shares, runs: new Set(shares.map((s) => s.runId)).size, elapsedSeconds: sum(shares.map((s) => s.elapsedSeconds)),
    costUsd: cost.amount, costCoverage: cost.coverage, aiSeconds: ai.amount, timeCoverage: ai.coverage, tokens: tokens.amount, tokenCoverage: tokens.coverage,
  }
}

/** shares → metric units: hit = the share's cost is known (cost.coverage's rate). */
export const taskUnits = (shares) => shares.map((s) => ({ rowId: s.row.id, hit: s.costUsd !== null, corrected: false, source: s.row.source, row: s.row }))
