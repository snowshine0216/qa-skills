// Scheduled automation-review sessions (SPEC-verify-areview-cost §4.4). Pure: logs/sessions/*.json joined
// to their registry/schedule-log.jsonl lines. scheduled.sh names each file <profile>-<UTC ts>-<letter>.json,
// stamped just after the line's startedAt (the session helper runs in between), so a file joins the line
// of its profile and letter that started at most SLACK_MS before it (the closest one). A file that is not
// a session log, not a session result, has no line, has a line with no run, or repeats a session id
// already joined is listed in `unmatched` with its reason, never dropped silently.
// Session D is placed in its case's fix folder (placeSession) when the line or a fix-session.json names it.
import { parseRunId, slug } from '../../../../../../lib/qa-review/index.mjs'
import { readingOfSessionJson } from './sessionLogReading.mjs'

export { readingOfSessionJson }

const NAME = /^(.+)-(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z-([ABCD])\.json$/
const SLACK_MS = 60_000
const FIX_LOOKBACK_MS = 30 * 60_000

/** <profile>-<yyyymmddThhmmssZ>-<A|B|C|D>.json → { profile, startedAt, letter } or null. */
export const parseLogName = (name) => {
  const m = NAME.exec(name)
  if (!m) return null
  const startedAt = `${m[2]}-${m[3]}-${m[4]}T${m[5]}:${m[6]}:${m[7]}Z`
  return Number.isNaN(Date.parse(startedAt)) ? null : { profile: m[1], startedAt, letter: m[8] }
}

/** '<profile>:<folder>' → 'automation-review/<profile>/<folder>' (the run folder under output/), or null. */
export const runDirOfRunId = (runId) => {
  const run = parseRunId(runId)
  return run ? `automation-review/${run.profile}/${runId.slice(run.profile.length + 1)}` : null
}

const gapMs = (line, name) => Date.parse(name.startedAt) - Date.parse(line.startedAt)

const lineOf = (name, lines) => lines
  .filter((l) => l.profile === name.profile && l.session === name.letter)
  .map((line) => ({ line, gap: gapMs(line, name) }))
  .filter(({ gap }) => gap >= 0 && gap <= SLACK_MS)
  .sort((a, b) => a.gap - b.gap)[0]?.line ?? null

const sessionOf = (file, name, line, read) => ({
  file: file.name, letter: name.letter, profile: name.profile, slot: line.slot, runId: line.runId, runDir: runDirOfRunId(line.runId),
  startedAt: line.startedAt, endedAt: line.endedAt, state: line.state, exitCode: line.exitCode,
  caseId: typeof line.case === 'string' && line.case !== '' ? line.case : null, ...read,
})

// One file → { session } or { reason }.
const joinOne = (file, lines) => {
  const name = parseLogName(file.name)
  if (!name) return { reason: 'NAME' }
  if (file.problem) return { reason: file.problem }
  const read = readingOfSessionJson(file.value)
  if (read.problem) return { reason: read.problem }
  const line = lineOf(name, lines)
  if (!line) return { reason: 'NO_SCHEDULE_LINE' }
  return runDirOfRunId(line.runId) ? { session: sessionOf(file, name, line, read) } : { reason: 'NO_RUN_ID' }
}

const step = (acc, file, lines) => {
  const { session, reason } = joinOne(file, lines)
  const id = session?.reading.sessionId
  if (session && !acc.seen.has(id)) return { ...acc, sessions: [...acc.sessions, session], seen: new Set([...acc.seen, id]) }
  return { ...acc, unmatched: [...acc.unmatched, { file: file.name, reason: reason ?? 'DUPLICATE_SESSION' }] }
}

/** files: [{ name, value } | { name, problem }] in name order; scheduleLines: valid line values → { sessions, unmatched }. */
export const joinSessionLogs = ({ files, scheduleLines }) => {
  const { sessions, unmatched } = files.reduce((acc, file) => step(acc, file, scheduleLines), { sessions: [], unmatched: [], seen: new Set() })
  return { sessions, unmatched }
}

// The fix whose fix-session.json (written by prepare-fix, just before session D) started last at or
// before the session, within FIX_LOOKBACK_MS.
const latestBefore = (startedAt, fixes) => {
  const at = Date.parse(startedAt)
  return fixes
    .filter((f) => Date.parse(f.startedAt) <= at && at - Date.parse(f.startedAt) <= FIX_LOOKBACK_MS)
    .sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt))[0] ?? null
}

const caseSlugOf = (session, fixes) => {
  if (session.caseId) return fixes.find((f) => f.caseId === session.caseId)?.slug ?? slug(session.caseId)
  return latestBefore(session.startedAt, fixes)?.slug ?? null
}

/** session: a joined session; fixes: its run's [{ slug, caseId, startedAt }] → the session with its runDir and caseSlug. */
export const placeSession = (session, fixes) => {
  const caseSlug = session.letter === 'D' ? caseSlugOf(session, fixes) : null
  return { ...session, caseSlug, runDir: caseSlug ? `${session.runDir}/handoff/fix/${caseSlug}` : session.runDir }
}
