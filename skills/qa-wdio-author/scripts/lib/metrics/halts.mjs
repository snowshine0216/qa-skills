// Owner-wait gaps of a qa-wdio-author run (SPEC-author-metrics "Human effort") — PURE.
// A halt is a `phase_halt` step record (stageLifecycle.mjs haltStage) whose reason is the structured halt
// text (HALT_REASON: <token>). Its gap runs from the halt ts to the resume: the start of the first stamped
// session after the halt, or, when the owner answered inside the same session, the first non-io trace
// record after the halt (a halt writes only io records after itself). Never resumed: end null (open).
const HALT_STEP = 'phase_halt'
const HALT_REASON = /^HALT_REASON:\s*([a-z0-9-]+)\s*$/m

const ms = (iso) => Date.parse(iso)

/** A trace record → whether it is a phase_halt step. */
export const isHaltRecord = (r) => r?.kind === 'step' && r.name === HALT_STEP && typeof r.ts === 'string'

/** Structured halt text → its HALT_REASON token, or null. */
export const haltReasonOf = (text) => (typeof text === 'string' ? HALT_REASON.exec(text)?.[1] ?? null : null)

/** A phase_halt record → its reason token, else `<stage>-halt`. */
export const haltNameOf = (r) => haltReasonOf(r.reason) ?? `${r.stage}-halt`

const earliest = (list) => list.reduce((a, b) => (a === null || ms(b) < ms(a) ? b : a), null)

const nextSessionStart = (sessions, t) => earliest(sessions
  .map((s) => s?.startedAt).filter((at) => typeof at === 'string' && ms(at) > t))

const nextTraceRecord = (records, t) => earliest(records
  .filter((r) => r?.kind !== 'io' && typeof r?.ts === 'string' && ms(r.ts) > t).map((r) => r.ts))

const gapOf = (records, sessions) => (r) => ({
  reason: haltNameOf(r),
  stage: r.stage,
  start: r.ts,
  end: earliest([nextSessionStart(sessions, ms(r.ts)), nextTraceRecord(records, ms(r.ts))].filter(Boolean)),
})

/** trace records, stamped sessions ([{ startedAt }]) → [{ reason, stage, start, end | null }] in trace order. */
export const haltGapsOf = (traceRecords, sessions = []) => {
  const records = Array.isArray(traceRecords) ? traceRecords : []
  return records.filter(isHaltRecord).map(gapOf(records, Array.isArray(sessions) ? sessions : []))
}

/** gaps → seconds spent in closed gaps (an open gap counts 0, the gateSecondsOf rule). */
export const gapSecondsOf = (gaps) => Math.round(gaps
  .filter((g) => g.end !== null)
  .reduce((sum, g) => sum + Math.max(0, ms(g.end) - ms(g.start)), 0) / 1000)
