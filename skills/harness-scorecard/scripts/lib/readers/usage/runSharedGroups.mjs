// Shared usage per overlap group, and not-recorded usage per run (SPEC-verify-areview-cost §4.8). Pure.
// A shared usage entry belongs to two or more runs (their windows overlap where it sits, or a
// subagent names them all). Runs linked by such entries form one group: the connected components of
// the overlaps that hold usage. Each group keeps its own runs, tokens and USD, so two separate
// overlaps in one session (two verify runs; a review run and a fix run) are paid or listed apart.
// A group's id is its runs joined by " + " (groups never share a run, so it is unique per session).
import { ownedBy } from './runAttribution.mjs'
import { pricedPart } from './runSteps.mjs'

const partOf = (items, rates) => {
  const { tokens, usd } = pricedPart(items, rates)
  return { tokens, usd }
}

// Merge the groups any of `linked` touches, with `linked`, into one sorted run list.
const merge = (groups, linked) => {
  const hit = groups.filter((g) => linked.some((k) => g.includes(k)))
  const rest = groups.filter((g) => !hit.includes(g))
  return [...rest, [...new Set([...hit.flat(), ...linked])].sort()]
}

export const groupIdOf = (runs) => runs.join(' + ')

// shared: the session's shared usage items ({ owner: { kind: 'shared', runs } }) → [{ id, runs, tokens, usd }] by id.
export const sharedGroups = (shared, rates) => shared
  .map((i) => i.owner.runs)
  .reduce(merge, [])
  .map((runs) => ({ id: groupIdOf(runs), runs, ...partOf(shared.filter((i) => runs.includes(i.owner.runs[0])), rates) }))
  .sort((a, b) => a.id.localeCompare(b.id))

// The usage each run with no step records owns, one part per run: [{ id, runs: [key], tokens, usd }].
export const notRecordedByRun = (items, keys, rates) => keys.map((key) => ({ id: key, runs: [key], ...partOf(ownedBy(items, key), rates) }))
