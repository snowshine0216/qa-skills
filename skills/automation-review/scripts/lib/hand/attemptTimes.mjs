// The CLI is the clock of a hand check (#1267, owner decision A, 2026-11-26), pure. The hand agent
// has no clock, so its own startedAt / endedAt are never trusted; hand-resume derives them from the
// mtimes of the evidence files in hand/<slug>/ (read at the I/O edge, outputs.mjs):
//   endedAt(n)     the latest mtime of attempt-<n>.json / attempt-<n>.png
//   startedAt(1)   the earliest mtime of any evidence file (the files the CLI writes, output.json
//                  and setup.json, and dot temp files are not evidence)
//   startedAt(n)   the endedAt of the latest earlier attempt on disk (else as attempt 1)
// Times are ISO UTC without milliseconds (finish.mjs isoNow format). Crash-safe re-run: a step log
// the CLI already rewrote carries timesFrom TIMES_FROM; its times stand and its new mtime is ignored.
export const TIMES_FROM = 'evidence-mtime'

const CLI_FILES = Object.freeze(['output.json', 'setup.json'])
const ATTEMPT_FILE = /^attempt-(\d+)\.(json|png)$/

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const isTime = (v) => typeof v === 'string' && !Number.isNaN(Date.parse(v))
const isoOf = (ms) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z')
const logName = (n) => `attempt-${n}.json`

const markedTimes = (log) => (isObject(log) && log.timesFrom === TIMES_FROM && isTime(log.startedAt) && isTime(log.endedAt)
  ? { startedAt: log.startedAt, endedAt: log.endedAt }
  : null)

const attemptNumbers = (names) => [...new Set(names.map((f) => ATTEMPT_FILE.exec(f)?.[1]).filter(Boolean).map(Number))].toSorted((a, b) => a - b)

// The mtimes that still date the agent's work: no CLI file, no temp file, no step log the CLI rewrote.
const evidenceMtimes = (mtimes, logs) => Object.entries(mtimes)
  .filter(([name]) => !CLI_FILES.includes(name) && !name.startsWith('.') && !markedTimes(logs[name]))

const derived = (evidence, n, prevEnd) => {
  const own = evidence.filter(([name]) => ATTEMPT_FILE.exec(name)?.[1] === String(n)).map(([, ms]) => ms)
  if (own.length === 0) return null
  const end = Math.max(...own)
  const start = Math.min(prevEnd ?? Math.min(...evidence.map(([, ms]) => ms)), end)
  return { startedAt: isoOf(start), endedAt: isoOf(end) }
}

/**
 * @param {{ mtimes: Record<string, number>, logs: Record<string, object|null> }} input mtimes (ms) of the
 *   files in hand/<slug>/; logs = the parsed attempt-<n>.json files there (null when not JSON)
 * @returns {Record<number, { startedAt: string, endedAt: string }>} per attempt number on disk
 */
export const attemptTimes = ({ mtimes, logs }) => {
  const evidence = evidenceMtimes(mtimes, logs)
  const step = ({ times, prevEnd }, n) => {
    const t = markedTimes(logs[logName(n)]) ?? derived(evidence, n, prevEnd)
    return t === null ? { times, prevEnd } : { times: { ...times, [n]: t }, prevEnd: Date.parse(t.endedAt) }
  }
  return attemptNumbers([...Object.keys(mtimes), ...Object.keys(logs)]).reduce(step, { times: {}, prevEnd: null }).times
}

const untimed = ({ startedAt: _s, endedAt: _e, timesFrom: _f, ...rest }) => rest

/** A step log with the CLI times and the marker in place of the agent's own; without times, untimed. */
export const stepLogWithTimes = (log, times) => (times ? { ...untimed(log), ...times, timesFrom: TIMES_FROM } : untimed(log))

/** The output attempts with the CLI times by n; an attempt the CLI cannot time loses the agent's times. */
export const attemptsWithTimes = (attempts, times) => attempts.map((a) => {
  if (!isObject(a)) return a
  const t = times[a.n]
  return t ? { ...untimed(a), ...t } : untimed(a)
})
