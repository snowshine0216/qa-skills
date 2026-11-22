// Where one session's usage goes (SPEC-verify-areview-cost §4.8 "Where usage goes"). Pure.
// Every usage entry gets exactly one owner, so nothing is counted twice (runs named by their key):
//   { kind: 'run', key }           one run
//   { kind: 'shared', runs }       two or more runs (overlapping windows, or a subagent naming several)
//   { kind: 'rest' }               no run: rest of session
// Main-thread usage belongs to the run whose window holds it. A subagent belongs, as a whole, to the
// run(s) its first user message names (namedRuns, matched at the I/O edge); else to the run whose
// window holds its first line; else to rest of session. Of the folders it names, a folder inside
// another named one wins (a fix folder handoff/fix/<slug> over its run folder); when several runs
// share the named folder, the one whose config knows the subagent's agentType wins, then the one
// whose window holds its first line.
import { holdersAt, windowsAt } from './runWindows.mjs'

const REST = Object.freeze({ kind: 'rest' })

const ownerOf = (keys) => {
  if (keys.length === 0) return REST
  if (keys.length === 1) return { kind: 'run', key: keys[0] }
  return { kind: 'shared', runs: keys }
}

const mostSpecific = (dirs) => dirs.filter((d) => !dirs.some((o) => o !== d && o.startsWith(`${d}/`)))

const narrowed = (pool, keep) => {
  const kept = pool.filter(keep)
  return kept.length > 0 ? kept : pool
}

// The runs of one named folder this subagent belongs to.
const keysInFolder = (runDir, subagent, windows, firstTs) => {
  const typed = narrowed(windows.filter((w) => w.runDir === runDir), (w) => (w.agentTypes ?? []).includes(subagent.agentType))
  const held = new Set(windowsAt(firstTs, typed).map((w) => w.key))
  return narrowed(typed, (w) => held.has(w.key)).map((w) => w.key)
}

const namedKeys = (subagent, windows, firstTs) => {
  const named = mostSpecific([...new Set(subagent.namedRuns ?? [])].filter((d) => windows.some((w) => w.runDir === d)))
  return named.flatMap((d) => keysInFolder(d, subagent, windows, firstTs)).sort()
}

const subagentOwner = (subagent, windows) => {
  const firstTs = subagent.firstTs ?? subagent.usage[0]?.ts
  const named = namedKeys(subagent, windows, firstTs)
  if (named.length > 0) return { owner: ownerOf(named), named: true }
  return { owner: ownerOf(holdersAt(firstTs, windows)), named: false }
}

const subagentItems = (subagent, windows) => {
  const { owner, named } = subagentOwner(subagent, windows)
  const tag = { id: subagent.id, agentType: subagent.agentType ?? null, named }
  return subagent.usage.map((entry) => ({ entry, owner, subagent: tag }))
}

// windows: runWindows output, each with optional agentTypes (the agentTypes its config maps to steps).
// → [{ entry, owner, subagent: null | { id, agentType, named } }]
export const tagUsage = ({ main, subagents, windows }) => [
  ...main.map((entry) => ({ entry, owner: ownerOf(holdersAt(entry.ts, windows)), subagent: null })),
  ...subagents.flatMap((s) => subagentItems(s, windows)),
]

// Active intervals ({ ts, ms }, lib/run-trace/usage/activeIntervals.mjs) tagged exactly like usage:
// a main-thread interval by the window holding its end, a subagent's by the owner its usage gets.
export const tagIntervals = ({ mainIntervals = [], subagents, windows }) => tagUsage({
  main: mainIntervals,
  subagents: subagents.map((s) => ({ ...s, firstTs: s.firstTs ?? s.usage[0]?.ts, usage: s.intervals ?? [] })),
  windows,
})

export const msOf = (items) => items.reduce((sum, i) => sum + i.entry.ms, 0)

export const ownedBy = (items, key) => items.filter((i) => i.owner.kind === 'run' && i.owner.key === key)
export const sharedBy = (items, key) => items.filter((i) => i.owner.kind === 'shared' && i.owner.runs.includes(key))
export const sharedItems = (items) => items.filter((i) => i.owner.kind === 'shared')
export const restItems = (items) => items.filter((i) => i.owner.kind === 'rest')
