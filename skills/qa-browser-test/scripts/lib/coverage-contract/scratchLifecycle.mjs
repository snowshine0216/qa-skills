// Pure: scratch clone fingerprinting, master-check serialization vs value parallelism,
// and cleanup-after-terminal decisions (ADR 0024 decision 3/7, plan D6). I/O — actually
// cloning/saving/deleting the scratch object — stays at the execution-stage edge
// (pipeline/executionStage.mjs and the scenario subagent it dispatches); this
// module only decides WHAT should happen, never performs the browser/file action itself.
import { createHash } from 'node:crypto'

// Pure: the scratch-clone identity an `artifact_ready` event carries, and the identity a
// `requires_artifact` consumer independently recomputes to check for a match (ADR 0024
// decision 7). Keyed on the producer unit plus the same fixture/env-build/contract fields
// Task 6 already established as the fingerprint vocabulary (checkResult.mjs's
// canCarryForwardCheck) — reused here for artifact readiness instead of check carry-
// forward, so "what invalidates a fingerprint" stays one concept across the contract.
// Deliberately excludes attempt/generation: a redispatch that re-saves the SAME producer
// unit under an unchanged fixture/env/contract still satisfies an already-computed
// expectation — only a fixture, environment/build, or contract-version change invalidates it.
export function computeScratchFingerprint({ unitId, fixtureName = null, envBuildIdentity = null, contractVersion = null }) {
  const canonical = JSON.stringify({ unitId, fixtureName, envBuildIdentity, contractVersion })
  return createHash('sha256').update(canonical).digest('hex')
}

// Pure: did this producer unit's dispatch attempt reach the point of saving its scratch
// artifact? Mirrors checkJournal.mjs's setup-vs-value split at the coarser, already-
// available v1-compatible result-status level: 'blocked' means a blocking step (setup/
// save) failed before completion — no artifact exists. 'pass' or 'fail' both mean the run
// reached completion (a later, non-blocking value assertion may still have failed) — the
// artifact was saved regardless (ADR 0024 decision 7: "even when a later authoring value
// assertion fails").
export function producedArtifact(resultStatus) {
  return resultStatus === 'pass' || resultStatus === 'fail'
}

// Pure: execution order for one unit's checks (ADR 0024 consequence: "shared fixtures
// force sequential checks unless the manifest proves isolated snapshots/scratch
// objects"). Sequential by default; parallel only when the unit EXPLICITLY declares
// isolation (`unit.scratch_isolated === true` — set only when Stage 2/3 proves every
// value check in the unit gets its own deterministic snapshot; never inferred from
// silence/absence). Every check keeps its own identity in `order` either way.
export function planCheckExecutionOrder(unit, checks) {
  const order = (checks || []).map((c) => c.check_id)
  const parallel = unit?.scratch_isolated === true
  return { mode: parallel ? 'parallel' : 'sequential', order }
}

// Pure: should the scratch clone backing this producer/consumer chain be cleaned up
// right now? Cleanup happens ONLY once the whole chain is terminal — the producer's own
// status AND every dependent consumption unit's status — so a live consumer can never
// have its artifact yanked mid-flight. Evidence (screenshots/journal/result.json) is
// never touched here; this decides the SCRATCH OBJECT only. `dependentStatuses` is the
// consumption side of the chain; an empty array (no consumers declared) means the
// producer's own terminal status is authoritative.
const TERMINAL_UNIT_STATUSES = new Set(['pass', 'fail', 'blocked'])

export function planScratchCleanup({ producerStatus, dependentStatuses = [] }) {
  const producerTerminal = TERMINAL_UNIT_STATUSES.has(producerStatus)
  const dependentsTerminal = (dependentStatuses || []).every((s) => TERMINAL_UNIT_STATUSES.has(s))
  const cleanup = producerTerminal && dependentsTerminal
  return { cleanup, reason: cleanup ? 'chain_terminal' : 'chain_in_progress' }
}
