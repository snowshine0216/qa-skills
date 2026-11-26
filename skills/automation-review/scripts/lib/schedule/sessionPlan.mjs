// Pure parts of a scheduled session (T24, ADR 0054; the I/O lives in ../cli/scheduled.mjs and
// scripts/scheduled.sh).
//   renderPrompt   a versioned prompt template (scheduled/prompts/*.md) with every {{KEY}} filled;
//                  a placeholder without a value throws, so a half-filled prompt is never sent
//   sessionOutcome the run a session worked on and the state it left it at: a run newer than the one
//                  before the session, or the run it was told to resume; otherwise no run
//   scheduleLine   one schedule-log.jsonl line (SPEC-scheduler "Clarified in T21"); reason only when given;
//                  trigger (grok-bot | terminal, SPEC-scheduler F2) is an additive field
//   lineDestination where a line goes: 'fires' (the profile's quiet fire log) for a not-due, round-pending or
//                  round-already-reviewed gate skip and for
//                  a repeated disabled skip of a slot already logged, else 'schedule-log' (SPEC-scheduler F2:
//                  hourly fires must not bury the slot lines areview.on-schedule scores)
//   pickFields     dot-path values of a JSON value as strings, for the bash launcher

const PLACEHOLDER = /\{\{([A-Z_]+)\}\}/g

export const renderPrompt = (template, vars) => {
  const missing = [...template.matchAll(PLACEHOLDER)].map((m) => m[1]).filter((k) => typeof vars[k] !== 'string')
  if (missing.length > 0) throw new Error(`prompt placeholders without a value: ${[...new Set(missing)].join(', ')}`)
  return template.replace(PLACEHOLDER, (_, key) => vars[key])
}

const NO_RUN = Object.freeze({ runId: null, state: 'skipped', reason: 'no-run' })

/** after: the profile's newest run after the session ({ runId, state }) or null. */
export const sessionOutcome = ({ beforeRunId, openRunId, after }) => {
  if (!after?.runId) return { ...NO_RUN }
  const worked = after.runId !== beforeRunId || after.runId === openRunId
  return worked ? { runId: after.runId, state: after.state } : { ...NO_RUN }
}

export const scheduleLine = ({ slot, profile, runId, session, startedAt, endedAt, state, exitCode, reason, trigger }) => ({
  slot, profile, runId, session, startedAt, endedAt, state, exitCode,
  ...(typeof reason === 'string' && reason !== '' ? { reason } : {}),
  ...(typeof trigger === 'string' && trigger !== '' ? { trigger } : {}),
})

const sameSlot = (a, b) => a.profile === b.profile && a.slot === b.slot

// Gate skips that repeat every hour and carry nothing new: not due, and (SPEC D2) a round still pending or already reviewed.
const QUIET_REASONS = Object.freeze(['not-due', 'round-pending', 'round-already-reviewed'])

/** line: a schedule line; logged: the valid lines already in schedule-log.jsonl. */
export const lineDestination = (line, logged) => {
  const gateSkip = line.session === null && line.state === 'skipped'
  if (gateSkip && QUIET_REASONS.includes(line.reason)) return 'fires'
  if (gateSkip && line.reason === 'disabled' && logged.some((l) => sameSlot(l, line))) return 'fires'
  return 'schedule-log'
}

const at = (value, path) => path.split('.').reduce((v, key) => (v === null || v === undefined ? undefined : v[key]), value)

const asText = (v) => {
  if (v === null || v === undefined) return ''
  return typeof v === 'object' ? JSON.stringify(v) : String(v)
}

export const pickFields = (value, paths) => paths.map((p) => asText(at(value, p)))
