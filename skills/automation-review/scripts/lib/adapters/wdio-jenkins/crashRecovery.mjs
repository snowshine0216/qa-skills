// Crashed specs (FAILED in chrome, no TC list) → failed TCs from the live reporter
// lines of the spec's worker. A spec's range on its worker runs from just after the
// worker's previous PASSED/FAILED line to its own FAILED line, so retries stay in
// and other specs on the same worker stay out. This runs alongside a Failed Detail
// block for other specs: `crashed` already excludes specs with a TC list. Pure.
import { parseLiveMarkers } from './parse/liveMarkers.mjs'
import { splitWorker, toLines } from './parse/lines.mjs'

const SPEC_RESULT = /^(?:PASSED|FAILED) in \S+ - /

/** `{ worker, from, to }` for the FAILED line `line` (1-based), or null without a worker prefix. */
export const specScope = (lines, line) => {
  const { worker } = splitWorker(lines[line - 1] ?? '')
  if (worker === null) return null
  const previous = lines
    .slice(0, line - 1)
    .map((t) => splitWorker(t))
    .findLastIndex((s) => s.worker === worker && SPEC_RESULT.test(s.text))
  return { worker, from: previous + 2, to: line }
}

const liveTcsOf = (lines, crashed) => {
  const scope = specScope(lines, crashed.line)
  return scope ? parseLiveMarkers(lines, scope) : []
}

// One case per TC id: skip ids the inventory or an earlier crashed spec already has.
const dedupe = (entries, known) =>
  entries.reduce(
    (acc, entry) => {
      const tcs = entry.tcs.filter((t) => !acc.seen.includes(t.tcId))
      return { seen: [...acc.seen, ...tcs.map((t) => t.tcId)], out: [...acc.out, { ...entry, tcs }] }
    },
    { seen: known, out: [] },
  ).out

/** @returns {{ recovered: { spec, line, tcs }[], crashed: { spec, line }[] }} */
export const recoverCrashed = (text, inventory) => {
  if (inventory.crashed.length === 0) return { recovered: [], crashed: [] }
  const lines = toLines(text)
  const entries = dedupe(
    inventory.crashed.map((c) => ({ ...c, tcs: liveTcsOf(lines, c) })),
    inventory.tcs.map((t) => t.tcId),
  )
  return {
    recovered: entries.filter((e) => e.tcs.length > 0),
    crashed: entries.filter((e) => e.tcs.length === 0).map(({ spec, line }) => ({ spec, line })),
  }
}
