// Evidence on disk and the closed verdict list of a dispatched hand check (SPEC-hand-check F1,
// owner decision 3, 2026-11-20), pure. Runs after the schema checks of validate.mjs.
//   PASS / FAIL       one attempt-<n>.json per attempt ({ n, steps: [{ action, url, observation }],
//                     outcome }, outcome as in the output) and REPRO.md. startedAt / endedAt are not
//                     the agent's (it has no clock, #1267): missing or unparseable times are never an
//                     error; hand-resume fills them from the evidence file mtimes (attemptTimes.mjs).
//   INCONCLUSIVE      only for an environment the check cannot use, with its evidence:
//                     host unreachable (attempt-1.json, the probe), login rejected (a screenshot),
//                     setup failed: <status> (setup.log.json); or unresolved <field>, a tool gap
//                     (allowed, shown as a gap, fixed by teaching the resolver).
//   BLOCKED           never: a dispatched check has already started.
// A missing file makes the first error exactly 'missing evidence' (the verdict reason becomes
// INCONCLUSIVE (invalid output: missing evidence)); the next errors name the files.
// ctx = { files (names in hand/<slug>/), logs ({ 'attempt-<n>.json': parsed | null }) }; one log per
// attempt the output lists (a FAIL stops at its first reproduction, validate.mjs checks the count).

export const AGENT_INCONCLUSIVE_REASONS = Object.freeze(['host unreachable', 'login rejected', 'setup failed: <status>', 'unresolved <field>'])
const OUTCOMES = Object.freeze(['expected', 'not-expected', 'blocked'])
const MISSING = 'missing evidence'
const REPRO = 'REPRO.md'
const SETUP_LOG = 'setup.log.json'
const BLOCKED_ERROR = 'verdict: a dispatched check ends PASS, FAIL PRODUCT, FAIL SCRIPT or INCONCLUSIVE with a listed reason'
const REASON_ERROR = 'verdict: INCONCLUSIVE needs a listed reason: host unreachable, login rejected, setup failed: status, unresolved field'

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const isStep = (s) => isObject(s) && typeof s.action === 'string' && s.action.trim() !== '' && (s.url === null || typeof s.url === 'string') && typeof s.observation === 'string'
const reasonOf = (verdict) => /^INCONCLUSIVE \((.+)\)$/.exec(verdict)?.[1] ?? null

/** The field of a tool-gap verdict `INCONCLUSIVE (unresolved <field>)`, else null. */
export const gapField = (verdict) => /^unresolved (.+)$/.exec(reasonOf(String(verdict)) ?? '')?.[1] ?? null

const logErrors = (name, log, n, expected) => {
  if (!isObject(log)) return [`${name}: must be a JSON object`]
  if (log.n !== n) return [`${name}: n must be ${n}`]
  if (!Array.isArray(log.steps) || !log.steps.every(isStep)) return [`${name}: steps must be a list of { action, url, observation }`]
  if (!OUTCOMES.includes(log.outcome) || (expected !== undefined && log.outcome !== expected)) return [`${name}: outcome must match attempts[${n - 1}].outcome`]
  return []
}

const missing = (names) => (names.length === 0 ? [] : [MISSING, ...names.map((f) => `evidence: ${f} does not exist`)])

const conclusiveErrors = (out, ctx) => {
  const names = out.attempts.map((_, i) => `attempt-${i + 1}.json`)
  const absent = [...names, REPRO].filter((f) => !ctx.files.includes(f))
  if (absent.length > 0) return missing(absent)
  return names.flatMap((name, i) => logErrors(name, ctx.logs[name], i + 1, out.attempts[i]?.outcome))
}

const hasShot = (out) => out.attempts.some((a) => typeof a?.screenshot === 'string')

const inconclusiveErrors = (out, ctx) => {
  const reason = reasonOf(out.verdict)
  if (reason === 'host unreachable') {
    if (!ctx.files.includes('attempt-1.json')) return missing(['attempt-1.json'])
    return logErrors('attempt-1.json', ctx.logs['attempt-1.json'], 1, out.attempts[0]?.outcome)
  }
  if (reason === 'login rejected') return hasShot(out) ? [] : [MISSING, 'evidence: a screenshot of the rejected login']
  if (/^setup failed: \S/.test(reason)) return ctx.files.includes(SETUP_LOG) ? [] : missing([SETUP_LOG])
  return gapField(out.verdict) ? [] : [REASON_ERROR]
}

/** Errors of the evidence and the verdict kind of a schema-valid output; [] when it stands. */
export const evidenceErrors = (out, ctx) => {
  const verdict = String(out.verdict)
  if (verdict === 'PASS' || verdict.startsWith('FAIL ')) return conclusiveErrors(out, ctx)
  if (verdict.startsWith('INCONCLUSIVE (')) return inconclusiveErrors(out, ctx)
  return [BLOCKED_ERROR]
}
