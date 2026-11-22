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

// Usage rows: the session rows and the run-cost rows that split them (SPEC-verify-areview-cost §4.8).
const USAGE_LANES = ['session-usage', 'run-cost']

const carries = (row, read) => {
  const source = sourceOfKind(row.source?.kind)
  if (USAGE_LANES.includes(row.lane)) return source === 'usage' && !read.has('usage')
  if (row.lane === 'verify') return source === 'jira' && !read.has('jira')
  return RUN_LANES.includes(row.lane) && RUN_SOURCES.includes(source) && !read.has(source)
}

const withoutUsage = ({ revision: _revision, ...row }) => {
  if (USAGE_LANES.includes(row.lane)) return row
  const { usage: _usage, models: _models, modelSource: _modelSource, ...facts } = row.facts
  return { ...row, facts }
}

// stored: the ledger's latest rows; read: Set of the sources this collect read (a source whose
// every receipt is an error counts as not read: readSources).
export const carriedRows = (stored, read) => stored.filter((row) => carries(row, read)).map(withoutUsage)

// A session log deleted by its runtime must not wipe the run split read while it existed: a fresh
// run-cost row read with no transcript gives way to the stored row of the same id that had one, as
// the session row keeps its cached reading. Never retired either (families.mjs owns no usage kind).
const hadTranscript = (row) => row.facts?.session?.transcriptFound === true
const lostTranscript = (row) => row.lane === 'run-cost' && row.facts?.session?.transcriptFound === false

export const keepStoredRunCost = (rows, stored) => {
  const before = new Map(stored.filter((r) => r.lane === 'run-cost' && hadTranscript(r)).map((r) => [r.id, r]))
  return rows.map((row) => {
    if (!lostTranscript(row) || !before.has(row.id)) return row
    const { revision: _revision, ...kept } = before.get(row.id)
    return kept
  })
}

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
