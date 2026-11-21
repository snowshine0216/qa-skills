// Pure steps between reading and writing a collect.
import { nextPresence } from '../ledger/seenKeys.mjs'
import { sourceOfKind } from './families.mjs'

// The usage join (settle/usage.mjs) needs both sides every collect. A partial collect carries the
// stored latest rows of each side it did not read: session rows when `usage` was not read, and the
// run rows a session can pay for when their source (grok, fixjobs, skills) was not read. They are
// joined again and written back (an unchanged digest is a no-op). Their old usage facts are
// dropped first, so the join recomputes them from the current sessions. Verify rows come from Jira
// and a defect-verify session pays for them, so they are carried when Jira was not read (or failed).
const RUN_LANES = ['fix', 'author-pr', 'plan-scenario', 'run-finding', 'pipeline-tc']
const RUN_SOURCES = ['grok', 'fixjobs', 'skills']

const carries = (row, read) => {
  const source = sourceOfKind(row.source?.kind)
  if (row.lane === 'session-usage') return source === 'usage' && !read.has('usage')
  if (row.lane === 'verify') return source === 'jira' && !read.has('jira')
  return RUN_LANES.includes(row.lane) && RUN_SOURCES.includes(source) && !read.has(source)
}

const withoutUsage = ({ revision: _revision, ...row }) => {
  if (row.lane === 'session-usage') return row
  const { usage: _usage, models: _models, modelSource: _modelSource, ...facts } = row.facts
  return { ...row, facts }
}

// stored: the ledger's latest rows; read: Set of the sources this collect read (a source whose
// every receipt is an error counts as not read: readSources).
export const carriedRows = (stored, read) => stored.filter((row) => carries(row, read)).map(withoutUsage)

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
