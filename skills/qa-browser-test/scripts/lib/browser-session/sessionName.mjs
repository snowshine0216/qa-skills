// Pure: derive a stable playwright-cli session name from a qa-browser-test run dir.
// Session names must be safe shell tokens — restrict to [A-Za-z0-9_-].

import { basename, dirname } from 'node:path'

// The macOS budget for a playwright-cli session name. The socket path is
// `$TMPDIR/pw-<id>/cli/<16hex>-<session-name>.sock` against the platform's 104-byte
// `sun_path` cap, which leaves roughly this many characters for the name itself.
// Exceeding it is a SILENT half-failure, not a clean error: `open` dies with
// `listen EINVAL` and registers nothing, yet `playwright-cli list` still reports the
// name while every subsequent command answers "is not open".
// Documented in skills/strategy-test/interaction-skills/named-session.md.
export const MAX_SESSION_NAME_LENGTH = 17

// The budget a caller can ACT on. A base name fitting is not enough: `qa-lane-probe-run` is
// exactly 17 and every one of its lanes is 20, so the number worth reporting is what is left
// for the run dir's feature segment once `qa-` and the widest lane suffix are paid for.
export const MAX_SESSION_FEATURE_LENGTH = MAX_SESSION_NAME_LENGTH - 3 - 3

// Enforce the budget above. Called where a session is about to be OPENED — never from the
// pure derivers below, which hundreds of fixtures hand long `mkdtemp` names and which have no
// business knowing whether their result will reach a browser. `where` names the call site so
// the error is actionable without a stack trace.
export function assertSessionNameFits(sessionName, where) {
  if (typeof sessionName !== 'string') {
    throw new TypeError(`${where}: session name must be a string, got ${typeof sessionName}`)
  }
  if (sessionName.length <= MAX_SESSION_NAME_LENGTH) return
  throw new Error(
    `${where}: session name '${sessionName}' is ${sessionName.length} chars, over the `
    + `${MAX_SESSION_NAME_LENGTH}-char macOS budget. Opening it would NOT fail loudly: the socket `
    + `never binds (listen EINVAL), \`playwright-cli list\` still reports status:open, and every `
    + `later command answers "is not open". Refused here instead. Fix by shortening the run dir's `
    + `feature segment to <= ${MAX_SESSION_FEATURE_LENGTH} chars (it pays for 'qa-' and a '-w<k>' `
    + `lane suffix); the name is not truncated automatically because it must stay unique across `
    + 'lanes AND concurrent features, and it is matched byte-for-byte by the prompt literal, the '
    + 'manifest env, run.json.pw_session_name, the scratch-GC prefix and the liveness grep.',
  )
}

// The run-scoped layout is `<...>/<feature>/runs/<runId>/`. Its basename is the run id
// (25 chars), which blows the budget above — but the feature key one level up is the
// short, stable identity the session naming used before run-scoping, and is what every
// existing session name in this skill's history looks like. The run boundary
// (lib/run-trace/runResolution.mjs) refuses a second unfinalized run per feature, so a
// feature-keyed session cannot collide with a concurrent sibling run in practice.
// Any other shape keeps the basename, so non-run-scoped callers are byte-identical.
function sessionIdentitySegment(trimmed) {
  if (basename(dirname(trimmed)) !== 'runs') return basename(trimmed)
  // `/runs/<id>` has no feature segment above it — its grandparent is the filesystem
  // root, whose basename is ''. Fall back to the basename rather than deriving a name
  // from nothing (which would throw `session-safe` and blame the wrong segment).
  const feature = basename(dirname(dirname(trimmed)))
  return feature === '' ? basename(trimmed) : feature
}

export function deriveSessionName(runDir) {
  if (typeof runDir !== 'string' || runDir.length === 0) {
    throw new Error('deriveSessionName: runDir must be a non-empty string')
  }
  const trimmed = runDir.replace(/\/+$/, '')
  const raw = sessionIdentitySegment(trimmed)
  const safe = raw.replace(/[^A-Za-z0-9_-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '')
  if (!safe) {
    throw new Error(`deriveSessionName: basename of '${runDir}' has no session-safe characters`)
  }
  return `qa-${safe}`
}

// The alphabet deriveSessionName's sanitizer produces. Anything else reaching a generated
// prompt would be interpolated into a `grep -qE` pattern and into double-quoted shell words —
// i.e. a regex/shell injection, not a session name. Callers that ACCEPT a name (rather than
// derive one) validate against this instead of escaping.
export const SESSION_NAME_PATTERN = /^[A-Za-z0-9_-]+$/

// The WHOLE contract a name must satisfy before it is rendered into a block that opens a
// browser: present, shell/grep-safe, and inside the socket budget. The three checks travel
// together because every such caller needs all three, and a caller that remembered two of them
// is exactly how the length check went two passes with no call site at all. Length stays
// delegated to assertSessionNameFits — this is one more CALLER of the budget, never a second
// definition of it. `where` names the call site so the error is actionable without a stack.
export function requireSessionName(sessionName, where) {
  if (typeof sessionName !== 'string' || sessionName.length === 0) {
    throw new Error(`${where}: sessionName is required — resolve it with unitSessionName(runDir, laneSession)`)
  }
  if (!SESSION_NAME_PATTERN.test(sessionName)) {
    throw new Error(`${where}: '${sessionName}' is not session-safe — the name is interpolated into a grep -qE pattern and a shell word, so it must match ${SESSION_NAME_PATTERN}`)
  }
  assertSessionNameFits(sessionName, where)
}

export const DEFAULT_LANES = 4
export const MAX_LANES = 5

// Pure: a per-lane session name `qa-<run>-w<k>` built on top of deriveSessionName so the
// base token stays shell-safe. k is a 1-based lane index.
export function deriveLaneSessionName(runDir, k) {
  if (!Number.isInteger(k) || k < 1) {
    throw new Error(`deriveLaneSessionName: lane index must be a positive integer, got ${k}`)
  }
  return `${deriveSessionName(runDir)}-w${k}`
}

// Pure: the lane session names for a run, clamped to [1, MAX_LANES].
export function laneSessionNames(runDir, n = DEFAULT_LANES) {
  const count = Math.max(1, Math.min(MAX_LANES, Number.isFinite(n) ? Math.floor(n) : DEFAULT_LANES))
  return Array.from({ length: count }, (_, i) => deriveLaneSessionName(runDir, i + 1))
}

// Pure: the ONE session-identity decision a dispatched unit has — its lane session if this
// dispatch is lane-parallel, otherwise the run's shared base session. Both
// buildScenarioManifest (for `requests[].openclaw.env`) and every prompt-building path (for the
// literal the bootstrap block renders) resolve through here, so the manifest and the prompt
// cannot name two different sessions.
//
// An EMPTY laneSession counts as "no lane", not as a lane named "". That is the shape a caller
// reaches by threading an absent lane through `?? ''`, and binding playwright-cli to "" is the
// corruption the block's removed `${VAR:?}` guard existed to catch.
export function unitSessionName(runDir, laneSession) {
  const lane = typeof laneSession === 'string' ? laneSession : ''
  return lane.length > 0 ? lane : deriveSessionName(runDir)
}

// Pure: assert a prompt already rendered for `promptSession` is being dispatched on the session
// it names. Guards the two ways a lane-parallel dispatch can render the WRONG literal — building
// prompts before lanes are assigned (every prompt gets the base name, and every lane then binds
// to the one session SKILL.md kills before fan-out), and reassigning a lane after the fact
// (buildScenarioBatchManifest's canaryWaves). An entry that records no promptSession is a
// legacy/test shape and passes: only a KNOWN divergence is a violation.
export function assertPromptSessionMatches(unitId, promptSession, dispatchSession) {
  if (!promptSession || promptSession === dispatchSession) return
  throw new Error(
    `session pin mismatch for ${unitId}: its prompt was rendered for '${promptSession}' but the `
    + `request dispatches on '${dispatchSession}'. Resolve the lane session BEFORE building the `
    + 'prompt — a prompt names its session as a literal, because a dispatched subagent gets no env.',
  )
}

// Pure: the GC prefix for scratch objects: `qa-<run>-scratch-`. Used to scope
// GC so it can never touch lane sessions or the canonical object.
export function scratchPrefix(runDir) {
  return `${deriveSessionName(runDir)}-scratch-`
}

// Pure: derive a stable scratch object name `qa-<run>-scratch-<sid>-<gen>-<rand>`.
// scenarioId and rand are sanitized to shell-safe tokens (same collapse as deriveSessionName).
// gen must be a positive integer (mirrors deriveLaneSessionName's guard).
// rand is a parameter so this function stays pure + testable; GC matches by prefix.
export function deriveScratchObjectName(runDir, scenarioId, gen, rand) {
  if (!Number.isInteger(gen) || gen < 1) {
    throw new Error(`deriveScratchObjectName: generation must be a positive integer, got ${gen}`)
  }
  const sanitize = (s) => String(s).replace(/[^A-Za-z0-9_-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '')
  const safeSid = sanitize(scenarioId)
  const safeRand = sanitize(rand)
  // Guard parity with deriveSessionName: an all-symbol scenarioId/rand sanitizes to '' and would
  // yield a malformed `qa-<run>-scratch--<gen>-` name (double-dash) on which distinct inputs collide.
  if (!safeSid) throw new Error(`deriveScratchObjectName: scenarioId '${scenarioId}' has no name-safe characters`)
  if (!safeRand) throw new Error(`deriveScratchObjectName: rand '${rand}' has no name-safe characters`)
  return `${scratchPrefix(runDir)}${safeSid}-${gen}-${safeRand}`
}
