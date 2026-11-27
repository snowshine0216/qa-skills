// Pure steps between reading and writing a collect.
import { nextPresence } from '../ledger/seenKeys.mjs'
import { sourceOfKind } from './families.mjs'

// The record join (settle/usage.mjs) needs both sides every collect: the run units and the task-metric
// records. A partial collect carries the stored latest rows of each side it did not read: the records when
// `taskmetrics` was not read, and the run rows a record can link when their source (fixjobs, skills) was
// not read. They are joined again and written back (an unchanged digest is a no-op). A run row's old link
// facts are dropped first (and a pre-T40 `usage`), so the join recomputes them from the current records.
// Verify rows come from Jira and a defect-verify record links them, so they are carried when Jira was not
// read (or failed). The usage lanes (session-usage, run-cost) are never carried (T40); a complete usage read
// retires them (T41, families.mjs), so a collect with or without `usage` settles the same rows.
const RUN_LANES = ['fix', 'author-pr', 'plan-scenario', 'run-finding']
const RUN_SOURCES = ['fixjobs', 'skills']
const RECORD_LANE = 'task-metric'

const carries = (row, read) => {
  const source = sourceOfKind(row.source?.kind)
  if (row.lane === RECORD_LANE) return source === 'taskmetrics' && !read.has('taskmetrics')
  if (row.lane === 'verify') return source === 'jira' && !read.has('jira')
  return RUN_LANES.includes(row.lane) && RUN_SOURCES.includes(source) && !read.has(source)
}

// A model the records gave goes back to the reader's hint (facts.declaredModel, settle/usage.mjs), or null,
// so a carry that links no record never labels a record model (e.g. 'mixed') as declared.
const modelOf = (row) => (row.facts.modelSource === 'record' ? row.facts.declaredModel ?? null : row.model)

const withoutLinks = ({ revision: _revision, ...row }) => {
  if (row.lane === RECORD_LANE) return row
  const { usage: _usage, records: _records, models: _models, modelSource: _modelSource, declaredModel: _hint, ...facts } = row.facts
  return { ...row, model: modelOf(row), facts }
}

// stored: the ledger's latest rows; read: Set of the sources this collect read (a source whose
// every receipt is an error counts as not read: readSources).
export const carriedRows = (stored, read) => stored.filter((row) => carries(row, read)).map(withoutLinks)

// The sources this collect actually read: requested, and at least one receipt that is not an error.
export const readSources = (requested, receipts, receiptIds) => new Set([...requested].filter((source) => {
  const mine = receipts.filter((r) => (receiptIds[source] ?? []).includes(r.sourceId))
  return mine.length === 0 || mine.some((r) => r.status !== 'error')
}))

// Jira can't read an archived issue, so its row has no labels; keep the last stored facts.
export const mergeArchived = (rows, storedDefects) => {
  const stored = new Map(storedDefects.map((r) => [r.id, r]))
  return rows.map((r) => {
    if (r.lane !== 'defect' || r.facts.archived !== true || !stored.has(r.id)) return r
    return { ...r, facts: { ...stored.get(r.id).facts, archived: true, factsComplete: true } }
  })
}

export const evidenceCounts = (evidence) =>
  Object.fromEntries(Object.entries(evidence ?? {}).map(([key, e]) => [key, e?.mergedPrs ?? 0]))

// current: Map key → presence. Observations apply in order; only a changed presence is recorded.
export const seenUpdates = (current, observations, at) => {
  const { updates } = observations.reduce((acc, { key, observation }) => {
    const before = acc.state.get(key) ?? null
    const after = nextPresence(before, observation)
    if (after === before || after === null) return acc
    return { state: new Map(acc.state).set(key, after), updates: [...acc.updates.filter((u) => u.key !== key), { key, presence: after, at, via: 'jira' }] }
  }, { state: current, updates: [] })
  return updates
}
