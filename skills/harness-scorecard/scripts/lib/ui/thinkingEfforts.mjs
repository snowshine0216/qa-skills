// The thinking effort of the records a function or a skill counts (SPEC-nft-tab-layout L5). Pure.
// The records are the same as the Spend's (taskCost.mjs taskShares, inside the page filter): a function reads its
// FUNCTION_TASK_SOURCES, a skill its cost key's TASK_SOURCES. levels: the distinct attempt thinking_effort levels of
// the attempts that pay it, low to high (an unknown level after, by name); k: records with at least one such attempt
// carrying an effort; n: the records. A record without effort (every backfill) lowers k, never adds a level.
import { rowPredicate } from '../metrics/filters.mjs'
import { FUNCTION_TASK_SOURCES, TASK_SOURCES, payingAttempts, taskShares } from '../metrics/taskCost.mjs'

const SCALE = Object.freeze(['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'])
const rankOf = (level) => (SCALE.includes(level) ? SCALE.indexOf(level) : SCALE.length)
const byScale = (a, b) => rankOf(a) - rankOf(b) || a.localeCompare(b)

const levelsOf = (attempts) => attempts.flatMap((a) => (typeof a?.thinking_effort === 'string' ? a.thinking_effort.split('/') : []))

// entries: [{ attempts }] (one per record) → { levels, k, n }.
const summaryOf = (entries) => {
  const perRecord = entries.map((e) => levelsOf(e.attempts))
  return { levels: [...new Set(perRecord.flat())].sort(byScale), k: perRecord.filter((l) => l.length > 0).length, n: entries.length }
}

/** rows: task-metric ledger rows → the effort summary over every attempt of each record. */
export const effortSummary = (rows) => summaryOf(rows.map((row) => ({ attempts: row.facts?.attempts ?? [] })))

// sources: task-source descriptors → one entry per record (a record two descriptors read is one record).
const entriesOf = (sources, rows, filter) => {
  const keep = rowPredicate(filter)
  const byRow = sources.flatMap((source) => taskShares(source, rows, keep).map((s) => [s.row.id, payingAttempts(source, s.row)]))
  const merged = byRow.reduce((acc, [id, attempts]) => ({ ...acc, [id]: [...(acc[id] ?? []), ...attempts] }), {})
  return Object.values(merged).map((attempts) => ({ attempts }))
}

/** fn: a FUNCTIONS entry; options: { filter } → its effort summary (none for a function with no task source). */
export const functionEffort = (fn, rows, { filter } = {}) => summaryOf(entriesOf(FUNCTION_TASK_SOURCES[fn.id] ?? [], rows, filter))

/** skillKey: a COST_SKILLS key; options: { filter } → its effort summary. */
export const skillEffort = (skillKey, rows, { filter } = {}) => summaryOf(entriesOf(TASK_SOURCES[skillKey] ? [TASK_SOURCES[skillKey]] : [], rows, filter))
