// Pure steps between reading and writing a collect.
import { nextPresence } from '../ledger/seenKeys.mjs'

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
