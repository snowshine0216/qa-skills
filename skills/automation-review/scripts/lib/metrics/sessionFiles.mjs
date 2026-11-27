// The saved scheduled sessions for `run.sh metrics backfill` (SPEC-areview-scheduled "Backfill"). Pure.
// scheduled.sh saves each session's `claude -p` JSON as logs/sessions/<profile>-<UTC start>-<letter>.json and appends
// one schedule-log.jsonl line per session { profile, session, runId, startedAt, endedAt, … } (scheduled.mjs `log`).
// The file's start is stamped after the line's startedAt (the session helper runs in between) and before its
// endedAt, so a file belongs to the line of its profile and letter whose [startedAt, endedAt] holds the file start
// (the latest such line). The line names no case: a session D's case is the fix it worked on (fixCaseAt).
const SESSION_FILE = /^([a-z0-9-]+)-(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z-([A-D])\.json$/
const FIX_SKILL = 'automation-review-fix'

const ms = (iso) => (typeof iso === 'string' ? Date.parse(iso) : NaN)

/** → { name, profile, letter, startedAt } | null (fire logs, .err.log and other names are not session files). */
export const sessionFileOf = (name) => {
  const m = SESSION_FILE.exec(name)
  if (!m) return null
  return { name, profile: m[1], letter: m[8], startedAt: `${m[2]}-${m[3]}-${m[4]}T${m[5]}:${m[6]}:${m[7]}Z` }
}

const holds = (line, at) => ms(line.startedAt) <= at && at <= ms(line.endedAt)

const lineOf = (file, lines) => lines
  .filter((l) => l.profile === file.profile && l.session === file.letter && holds(l, ms(file.startedAt)))
  .toSorted((a, b) => ms(b.startedAt) - ms(a.startedAt))[0] ?? null

/**
 * @param {{ names: string[] (the logs/sessions folder), lines: object[] (valid schedule-log lines) }} input
 * @returns {{ name, profile, letter, startedAt, runId: string|null }[]} oldest first
 */
export const sessionTargetsOf = ({ names, lines }) => names
  .map(sessionFileOf)
  .filter(Boolean)
  .map((file) => ({ ...file, runId: lineOf(file, lines)?.runId ?? null }))
  .toSorted((a, b) => ms(a.startedAt) - ms(b.startedAt) || a.name.localeCompare(b.name))

// A fix's automation-review-fix window: the earliest start to the latest end (open while any stamp has no end).
const windowOf = (fix) => {
  const stamps = (fix.stamps ?? []).filter((s) => s?.skill === FIX_SKILL && Number.isFinite(ms(s.startedAt)))
  if (stamps.length === 0) return null
  const open = stamps.some((s) => !Number.isFinite(ms(s.endedAt)))
  return { from: Math.min(...stamps.map((s) => ms(s.startedAt))), to: open ? Infinity : Math.max(...stamps.map((s) => ms(s.endedAt))) }
}

const startedBy = (fix, at) => !(ms(fix.session?.startedAt) > at)

const byWindow = (fixes, at) => fixes.find((f) => {
  const w = windowOf(f)
  return w !== null && w.from <= at && at <= w.to
})

const byResult = (fixes, at) => fixes
  .filter((f) => startedBy(f, at) && ms(f.result?.at) >= at)
  .toSorted((a, b) => ms(a.result.at) - ms(b.result.at))[0]

/**
 * The case a session D started at `startedAt` worked on: the fix whose automation-review-fix window holds the start,
 * else the fix (not started after the session) with the earliest result at or after it; null when none.
 * @param {{ fixes: { caseId, session?, result?, stamps? }[] (factsIo readRunFacts fixes), startedAt: string }} input
 */
export const fixCaseAt = ({ fixes, startedAt }) => {
  const at = ms(startedAt)
  return (byWindow(fixes, at) ?? byResult(fixes, at))?.caseId ?? null
}
