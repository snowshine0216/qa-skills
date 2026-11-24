// Plan facts for the side by side and the owner's time (SPEC-scorecard-formal-tab §3, SPEC-plan-stage-
// trace §5). Pure. A plan with no file to count from is null ("not recorded"), never 0.
import { tableRows } from './markdownTable.mjs'

const ALIGN_HEADER = ['#', 'Ask / compare', 'Why it matters', 'Plan link']
const GATE = 'owner-review'
const MINUTES = /^owner-minutes:(\d+(?:\.\d+)?)$/

// Distinct open-question ids (Qn) named anywhere in the plan and its briefing.
export const questionCount = (texts) => {
  const present = texts.filter((t) => typeof t === 'string')
  if (!present.length) return null
  return new Set(present.flatMap((t) => t.match(/\bQ\d+\b/g) ?? [])).size
}

// Rows of the briefing's "Align with developers" table.
export const alignmentRows = (briefing) => {
  if (typeof briefing !== 'string') return null
  return tableRows(briefing, ALIGN_HEADER)?.length ?? null
}

// Cases in the frozen AI draft (draft.frozen.json caseIds).
export const caseCount = (frozen) => (Array.isArray(frozen?.caseIds) ? frozen.caseIds.length : null)

const gateRecords = (trace) => trace.filter((r) => r?.kind === 'stage' && r.stage === GATE && typeof r.ts === 'string')

// Pair each open with the next close; an open gate (the owner has not answered yet) has no time.
const gateWindows = (records) => records.reduce((acc, r) => {
  if (r.lifecycle === 'open') return { ...acc, open: r.ts }
  if (r.lifecycle !== 'close' || !acc.open) return acc
  return { open: null, windows: [...acc.windows, { ms: Date.parse(r.ts) - Date.parse(acc.open), reason: r.reason ?? null }] }
}, { open: null, windows: [] }).windows

// trace: parsed trace.jsonl records → { gateWallMs, ownerMinutes, gates }. The gate's wall time is an
// upper bound (the owner may be away); the minutes are what the owner reported on the close record.
export const ownerTime = (trace) => {
  const windows = gateWindows(gateRecords(trace))
  if (!windows.length) return { gateWallMs: null, ownerMinutes: null, gates: 0 }
  const minutes = windows.map((w) => MINUTES.exec(w.reason ?? '')?.[1]).filter(Boolean).map(Number)
  return {
    gateWallMs: windows.reduce((sum, w) => sum + w.ms, 0),
    ownerMinutes: minutes.length ? minutes.reduce((a, b) => a + b, 0) : null,
    gates: windows.length,
  }
}
