// Where one session's usage goes (SPEC-verify-areview-cost §4.8 "Where usage goes"). Pure.
// Every usage entry gets exactly one owner, so nothing is counted twice:
//   { kind: 'run', runDir }        one run
//   { kind: 'shared', runs }       two or more runs (overlapping windows, or a subagent naming several)
//   { kind: 'rest' }               no run: rest of session
// Main-thread usage belongs to the run whose window holds it. A subagent belongs, as a whole, to the
// run(s) its first user message names (namedRuns, matched at the I/O edge); else to the run whose
// window holds its first line; else to rest of session.
import { holdersAt } from './runWindows.mjs'

const REST = Object.freeze({ kind: 'rest' })

const ownerOf = (runDirs) => {
  if (runDirs.length === 0) return REST
  if (runDirs.length === 1) return { kind: 'run', runDir: runDirs[0] }
  return { kind: 'shared', runs: runDirs }
}

const subagentOwner = (subagent, windows) => {
  const known = new Set(windows.map((w) => w.runDir))
  const named = [...new Set(subagent.namedRuns ?? [])].filter((d) => known.has(d)).sort()
  if (named.length > 0) return { owner: ownerOf(named), named: true }
  const firstTs = subagent.firstTs ?? subagent.usage[0]?.ts
  return { owner: ownerOf(holdersAt(firstTs, windows)), named: false }
}

const subagentItems = (subagent, windows) => {
  const { owner, named } = subagentOwner(subagent, windows)
  const tag = { id: subagent.id, agentType: subagent.agentType ?? null, named }
  return subagent.usage.map((entry) => ({ entry, owner, subagent: tag }))
}

// → [{ entry, owner, subagent: null | { id, agentType, named } }]
export const tagUsage = ({ main, subagents, windows }) => [
  ...main.map((entry) => ({ entry, owner: ownerOf(holdersAt(entry.ts, windows)), subagent: null })),
  ...subagents.flatMap((s) => subagentItems(s, windows)),
]

export const ownedBy = (items, runDir) => items.filter((i) => i.owner.kind === 'run' && i.owner.runDir === runDir)
export const sharedBy = (items, runDir) => items.filter((i) => i.owner.kind === 'shared' && i.owner.runs.includes(runDir))
export const sharedItems = (items) => items.filter((i) => i.owner.kind === 'shared')
export const restItems = (items) => items.filter((i) => i.owner.kind === 'rest')
