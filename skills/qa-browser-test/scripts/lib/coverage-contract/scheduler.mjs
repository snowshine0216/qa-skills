// Pure: typed-dependency eligibility, secondary-canary parity batching, and
// failure-triggered expansion (ADR 0024 decisions 6-7 / plan D6). I/O — reading the
// manifest/journal/events off disk, writing spawn manifests — stays at the
// pipeline/executionStage.mjs / scenarioRunner.mjs edge; every export here is a pure
// function of its arguments.
import { computeScratchFingerprint } from './scratchLifecycle.mjs'
import { classifyRetry, shouldRetryCheck } from './retryClassifier.mjs'
import { isConsumeCompatible } from './consumeCompatibility.mjs'

export { isConsumeCompatible }

// Task 7 (coverage-contract v3): the v3 CAMPAIGN scheduler — master-first per
// campaign, P0/P1-before-P2/P3, mandatory-canary unlock on master pass, typed
// failure propagation, state-compatible batching — lives in
// campaignScheduler.mjs (its own module, keeping both files under the size
// bar) and is re-exported here so scheduler.mjs remains the single scheduling
// import surface. The v2 machinery below is untouched by v3 runs.
export {
  selectRunnableUnits, activationEventsAfterMasterPass, propagationEventsForFailure,
  batchStateCompatible, isRunComplete,
} from './campaignScheduler.mjs'

// Pure: is one typed dependency edge satisfied right now? `requires_pass` (an edge
// genuinely tied to the producer's full success) reads `journalStatuses` — the producer
// unit's own aggregated terminal status. `requires_artifact` (the default edge — see
// typedDependencies.mjs) is satisfied purely by an `artifact_ready` EVENT carrying the
// exact scratch fingerprint this dependency expects, independent of the producer's
// overall status — so a later authoring value failure never retroactively blocks a
// consumer that only needed the artifact (ADR 0024 decision 7).
function statusFor(journalStatuses, unitId) {
  return journalStatuses instanceof Map ? journalStatuses.get(unitId) : journalStatuses?.[unitId]
}

function consumeIdentityCompatible(dep, event) {
  const requirement = dep.requirement ?? event.producer_identity?.requirement
  if (!requirement) return true
  return isConsumeCompatible({
    producer: event.producer_identity ?? {
      fixtureOid: dep.fixtureOid ?? dep.fixtureName ?? null,
      accountUsername: event.account_username ?? null,
      requirement,
    },
    consumer: {
      requirement,
      accountUsername: dep.accountUsername ?? null,
      oracle: dep.oracle ?? null,
      fixtureOid: dep.fixtureOid ?? dep.fixtureName ?? null,
    },
    observed: event.instance_state ?? dep.observedState ?? null,
  }).compatible
}

function isDependencySatisfied(dep, journalStatuses, events) {
  if (dep.type === 'requires_pass') {
    return statusFor(journalStatuses, dep.from) === 'pass'
  }
  const expected = computeScratchFingerprint({
    unitId: dep.from,
    fixtureName: dep.fixtureName ?? null,
    envBuildIdentity: dep.envBuildIdentity ?? null,
    contractVersion: dep.contractVersion ?? null,
  })
  const matched = (events || []).find((e) =>
    e.kind === 'artifact_ready' && e.unit_id === dep.from && e.scratch_fingerprint === expected)
  return Boolean(matched) && consumeIdentityCompatible(dep, matched)
}

// Pure: a unit is eligible once EVERY typed dependency targeting it is satisfied. A unit
// with no dependencies (nothing points at it) is always eligible.
export function isUnitEligible(unit, journalStatuses, events) {
  return (unit?.dependencies || []).every((dep) => isDependencySatisfied(dep, journalStatuses, events))
}

// Pure: "compatible" secondary canaries share (surface, mode, fixture) — the exact axis
// fixtureGroups.mjs already partitions secondary coverage on — so canaries batched onto
// the same wave never contend for the same scratch object (scratch-safety by construction).
function compatibilityKey(c) {
  return JSON.stringify([c.surface, c.mode, c.fixture ?? null])
}

// Pure: distribute compatible secondary canaries into at most `laneCount` wave requests.
// Grouping never merges a canary's own identity — each stays its own entry inside
// `wave.canaries`, carrying its own unitId/checkId, so downstream commit/journal writes
// remain fully per-unit (ADR 0024 decision 2: "their identities, journals, evidence, and
// statuses never merge"). Compatibility clusters are packed round-robin across waves so
// no single wave silently absorbs every canary when there are more clusters than lanes.
export function batchSecondaryCanaries(groups, laneCount) {
  const lanes = Math.max(1, Number.isFinite(laneCount) ? Math.floor(laneCount) : 1)
  const canaries = groups || []
  if (canaries.length === 0) return []

  const byCompatibility = new Map()
  canaries.forEach((c) => {
    const key = compatibilityKey(c)
    byCompatibility.set(key, [...(byCompatibility.get(key) || []), c])
  })
  const clusters = [...byCompatibility.values()]

  const waveCount = Math.min(lanes, clusters.length)
  const waves = Array.from({ length: waveCount }, (_, lane) => ({ lane, canaries: [] }))
  clusters.forEach((cluster, i) => { waves[i % waveCount].canaries.push(...cluster) })
  return waves
}

// Pure: has this check exhausted its dispatch budget right now? `maxSpawnAttempts` MUST
// be passed explicitly by the caller (pipeline/stageLimits.mjs's MAX_SPAWN_ATTEMPTS) —
// retryClassifier.shouldRetryCheck defaults an omitted cap to Infinity, which would
// silently grant unlimited check-level retries before expansion ever triggers (this is
// the Task 6 reviewer-flagged latent risk Task 7 closes). Only a fail/flaky LATEST event
// with no retry budget left counts as terminal-for-expansion.
export function isCheckTerminal({ checkEvents, maxSpawnAttempts }) {
  const events = checkEvents || []
  if (events.length === 0) return false
  const latest = events[events.length - 1]
  if (latest.status !== 'fail' && latest.status !== 'flaky') return false
  const classification = classifyRetry(latest.evidence)
  return !shouldRetryCheck({ classification, attemptsSoFar: events.length, maxSpawnAttempts })
}

// Pure: which fixture group does `checkId` belong to — as its canary OR any required/
// conditional member? Membership, not literal canary equality, so an already-activated
// diagnostic's own later failure still resolves to full-group expansion (D6's "that
// diagnostic's own failure expands the group fully").
function findGroupFor(fixtureGroups, checkId) {
  return (fixtureGroups || []).find((g) =>
    g.canaryCheckId === checkId
    || (g.requiredCheckIds || []).includes(checkId)
    || (g.conditionalCheckIds || []).includes(checkId))
}

// Fix A3 part 3 (Task 8): an ACCEPTANCE check (check_kind: 'acceptance') never
// triggers failure-based expansion — expansion is an ITERATION-only concept (a
// fixture group's conditional diagnostics, or a matching secondary dimension/value).
// This is an EXPLICIT check_kind guard rather than reliance on the incidental fact
// that buildAcceptanceChecks always stamps status_kind:'required' and fixtureGroups.mjs
// never lists an acceptance check_id in a group — a schema-1/legacy check with no
// check_kind field at all is treated as iteration (undefined !== 'acceptance'),
// unaffected.
function activateSecondaryFailure(manifest, check) {
  if (check.check_kind === 'acceptance') return []
  const group = findGroupFor(manifest.fixture_groups, check.check_id)
  return group ? [...group.conditionalCheckIds].filter((id) => !isAcceptanceCheckId(manifest, id)) : []
}

// Pure: is `checkId` an acceptance check per the manifest's own checks[]? Guards
// activateSecondaryFailure's returned ids against a malformed/legacy fixture_groups
// entry that (incorrectly) lists an acceptance check_id as a conditional member.
function isAcceptanceCheckId(manifest, checkId) {
  return (manifest.checks || []).some((c) => c.check_id === checkId && c.check_kind === 'acceptance')
}

// Pure: which secondary diagnostic matches a failed MASTER value? Same (dimension,
// value) as the failed master check, on a manifest-declared secondary check that is
// still `conditional` (not already active) and whose fixture is bound — "wherever an
// artifact-ready fixture exists" (ADR 0024 decision 6). Never an acceptance check
// (Task 8) — see activateSecondaryFailure's comment for why this is explicit.
function activateMasterFailure(manifest, check) {
  if (check.check_kind === 'acceptance') return []
  return (manifest.checks || [])
    .filter((c) => c.coverage_depth === 'secondary'
      && c.check_kind !== 'acceptance'
      && c.dimension === check.dimension && c.value === check.value
      && c.fixture_name != null
      && c.status_kind === 'conditional')
    .map((c) => c.check_id)
}

// Pure: ADR 0024 decision 6 — a failed/confirmed-flaky secondary canary (or an already-
// activated diagnostic that itself later fails) widens its whole fixture group; a
// failed/flaky master value activates the matching secondary diagnostic. Any other
// status is not a failure trigger and activates nothing. `failedCheck` may be a bare
// `{check_id, status}` — the check's full manifest fields (dimension/value/coverage_depth)
// are looked up from `manifest.checks` so the caller never has to pass them redundantly.
export function activateAfterFailure(manifest, failedCheck) {
  if (failedCheck?.status && failedCheck.status !== 'fail' && failedCheck.status !== 'flaky') return []
  const check = (manifest?.checks || []).find((c) => c.check_id === failedCheck?.check_id) ?? failedCheck
  if (!check) return []
  if (check.coverage_depth === 'secondary') return activateSecondaryFailure(manifest, check)
  if (check.coverage_depth === 'master') return activateMasterFailure(manifest, check)
  return []
}
