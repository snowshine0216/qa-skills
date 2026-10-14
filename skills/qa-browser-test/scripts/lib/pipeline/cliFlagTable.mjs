// skills/qa-browser-test/scripts/lib/pipeline/cliFlagTable.mjs
// The value-taking flags runStage.mjs accepts, split out of pipeline/cliArgs.mjs's
// parseArgs under the qa-browser-test size ratchet. Pure.
//
// This was a 30-branch `else if (rest[i] === '--flag')` chain. Every comparison was
// exact string equality against a distinct flag, so at most one branch could ever match
// a token and the chain's ORDER was never behaviour — which is what makes a table an
// equivalent shape rather than a rewrite. Pinned as an equivalence probe, not asserted.

const raw = (value) => value
const numberOr = (fallback) => (value) => Number(value) || fallback
const exactlyTrue = (value) => value === 'true'

// flag -> { key, coerce }. Grouped as the chain was, so the diff stays readable.
const VALUE_FLAGS = {
  '--qa-plan': { key: 'qaPlan', coerce: raw },
  '--objects-to-create': { key: 'objectsToCreate', coerce: raw },
  '--reuse-plan-from': { key: 'reusePlanFrom', coerce: raw },
  // `Number(x) || 10`: '0' and 'abc' alike fall back to 10, so '0' cannot mean "no timeout".
  '--scenario-timeout': { key: 'scenarioTimeout', coerce: numberOr(10) },
  '--scenario-filter': { key: 'scenarioFilter', coerce: raw },
  // write-meta flags (Block 1 / 3 post-dispatch contract)
  '--wiki-articles': { key: 'wikiArticles', coerce: numberOr(0) },
  '--lessons-in': { key: 'lessonsIn', coerce: numberOr(0) },
  '--lessons-out': { key: 'lessonsOut', coerce: numberOr(0) },
  '--agent-name': { key: 'agentName', coerce: raw },
  '--agent-runtime': { key: 'agentRuntime', coerce: raw },
  '--fallback-used': { key: 'fallbackUsed', coerce: exactlyTrue },
  '--started-at': { key: 'startedAt', coerce: raw },
  '--completed-at': { key: 'completedAt', coerce: raw },
  '--nothing-durable': { key: 'nothingDurable', coerce: exactlyTrue },
  '--created': { key: 'created', coerce: exactlyTrue },
  '--profiles-delete': { key: 'profilesDeleteMode', coerce: raw },
  '--profile-registry': { key: 'profileRegistry', coerce: raw },
  '--profile': { key: 'profileCliDefault', coerce: raw },
  '--subagent': { key: 'subagent', coerce: raw },
  '--manifest-path': { key: 'manifestPath', coerce: raw },
  '--session': { key: 'session', coerce: raw },
  // #374: kept RAW. `Number(x) || 1` mapped '0', '-1', 'abc' and absent alike onto 1,
  // silently mis-booking the retry budget. The sub-command handlers validate via
  // parseAttemptArg and fail loudly instead.
  '--attempt': { key: 'attempt', coerce: raw },
  '--generation': { key: 'generation', coerce: raw },
  '--parallel': { key: 'parallel', coerce: exactlyTrue },
  '--session-owner-dir': { key: 'sessionOwnerDir', coerce: raw },
  '--request-index': { key: 'requestIndex', coerce: raw },
  '--runtime': { key: 'runtime', coerce: raw },
  '--task-handle': { key: 'taskHandle', coerce: raw },
  '--spawned-at': { key: 'spawnedAt', coerce: raw },
  '--bound-at': { key: 'boundAt', coerce: raw },
  '--requested-at': { key: 'requestedAt', coerce: raw },
  '--terminated-at': { key: 'terminatedAt', coerce: raw },
  '--outcome': { key: 'outcome', coerce: raw },
  '--kind': { key: 'dispatchKind', coerce: raw },
  '--dispatch-id': { key: 'dispatchId', coerce: raw },
  '--dispatch-digest': { key: 'dispatchDigest', coerce: raw },
  '--request-digest': { key: 'requestDigest', coerce: raw },
  // waive-gate flags (Phase 2a) — a waiver must name the gate, say why, and name a human.
  '--gate': { key: 'gate', coerce: raw },
  '--reason': { key: 'reason', coerce: raw },
  '--approved-by': { key: 'approvedBy', coerce: raw },
  // reingest-unit flag (Phase 1b) — the explicit escape hatch that replaces hand-editing
  // coverage_v3_unit_journal.json.
  '--unit-id': { key: 'unitId', coerce: raw },
  // record-manual-gate flag — the terminal verdict an off-browser gate result carries.
  // Named `--verdict`, not `--status`: run.sh's own `--status <RUN_ID>` is a different
  // thing entirely, and two meanings for one flag name across one CLI is a trap.
  '--verdict': { key: 'verdict', coerce: raw },
  '--evidence-file': { key: 'evidenceFile', coerce: raw },
  '--reason-file': { key: 'reasonFile', coerce: raw },
  '--policy-file': { key: 'policyFile', coerce: raw },
  '--bindings-file': { key: 'bindingsFile', coerce: raw },
  '--checkpoint-file': { key: 'checkpointFile', coerce: raw },
  '--ack-file': { key: 'ackFile', coerce: raw },
  '--auxiliary-file': { key: 'auxiliaryFile', coerce: raw },
  '--aux-id': { key: 'auxId', coerce: raw },
  '--result-file': { key: 'resultFile', coerce: raw },
  '--blocker-id': { key: 'blockerId', coerce: raw },
  '--state': { key: 'admissionState', coerce: raw },
  '--action-argv-file': { key: 'actionArgvFile', coerce: raw },
  '--browser-cli-path': { key: 'browserCliPath', coerce: raw },
  '--lease-file': { key: 'leaseFile', coerce: raw },
  '--exploration-decision-file': { key: 'explorationDecisionFile', coerce: raw },
}

// The one flag that takes no value. It must not consume the following token, or
// `--profiles-list --profile chrome` would swallow `--profile`.
const VALUELESS_FLAGS = {
  '--profiles-list': 'profilesListMode',
  '--legacy-plan': 'legacyPlan',
  '--check': 'checkOnly',
}

/**
 * Pure: `{ key, coerce }` for a value-taking flag, or null.
 *
 * `Object.hasOwn` for the #446 reason: VALUE_FLAGS is an object literal, and while
 * every real flag starts with `--`, this is raw operator input and a bare lookup would
 * answer inherited Object.prototype members with a function.
 */
export function valueFlagFor(flag) {
  return Object.hasOwn(VALUE_FLAGS, flag) ? VALUE_FLAGS[flag] : null
}

/** Pure: the option name a valueless flag sets to true, or null. */
export function valuelessFlagFor(flag) {
  return Object.hasOwn(VALUELESS_FLAGS, flag) ? VALUELESS_FLAGS[flag] : null
}
