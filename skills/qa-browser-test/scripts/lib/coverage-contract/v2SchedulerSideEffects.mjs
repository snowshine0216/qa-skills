// skills/qa-browser-test/scripts/lib/coverage-contract/v2SchedulerSideEffects.mjs
// Slice 7b (Task 12b) of the runStage.mjs decomposition (see
// docs/2026-07-27-qa-browser-test-runstage-decomposition/). Split out of
// v3ExecutionDispatch.mjs (Slice 7a): isUnitEligibleInRun,
// emitExpansionForTerminalFailures, and applyV2SchedulerSideEffects — the
// coverage-contract v2 half of that module's original six-symbol cluster.
// Slice 7a grouped all six functions by "everything runExecution reaches
// into" (a property of the caller, not of the callees); the review that
// opened this slice found the six are actually two disjoint call-graph
// islands — this v2 trio, and the v3 trio left behind in
// v3ExecutionDispatch.mjs — with zero call edges between them, so splitting
// them apart here changes no call site's behavior. isUnitEligibleInRun has
// no in-module caller at all; its only consumer is
// runStageArtifactReady.test.mjs's direct-function proof.

import { join } from 'node:path'
import { readJson, nowIso } from '../../../../../lib/json-io.mjs'
import { appendArtifactReadyEvent, appendChecksActivatedEvent, readEvents } from '../unit-commit/eventsLogger.mjs'
import { unitCheckJournalPath } from '../unit-commit/unitContainer.mjs'
import { isUnitEligible, activateAfterFailure, isCheckTerminal } from './scheduler.mjs'
import { computeScratchFingerprint, producedArtifact } from './scratchLifecycle.mjs'
import { buildDependencyView } from './unitScheduling.mjs'
import { MAX_SPAWN_ATTEMPTS } from '../pipeline/stageLimits.mjs'
import { readStageDispatches } from '../dispatch-control/stageDispatchLedger.mjs'
import { liveProducerIdentityInput, resolveProducerAccountUsername } from './producerAccount.mjs'
import { buildProducerIdentity } from './producerIdentity.mjs'

// I/O: typed-dependency eligibility for one unit, reading the frozen manifest + events
// log straight off disk. This is the SAME composition runExecution's live `isUnblocked`
// gate below uses — exposed as its own export so it is independently testable against a
// temp run dir (see runStageArtifactReady.test.mjs) without driving the whole execution
// stage. A missing manifest (v1 run) or a unit with no typed dependencies is always
// eligible — isUnitEligible already returns true for an empty dependency list.
export async function isUnitEligibleInRun(runDir, unitId, statusById) {
  const manifest = await readJson(join(runDir, 'coverage_execution_manifest.json'), null)
  if (!manifest) return true
  const events = await readEvents(runDir)
  return isUnitEligible(buildDependencyView(manifest, unitId), statusById, events)
}

// I/O: for each of `unitId`'s manifest checks whose journal history has run out of retry
// budget (isCheckTerminal, with the EXPLICIT MAX_SPAWN_ATTEMPTS cap — never the
// retryClassifier default of Infinity), compute the failure-triggered activation set
// (scheduler.activateAfterFailure) and persist it as a `checks_activated` event. Never
// throws on a missing/empty journal — a v2 unit whose executor has not yet journaled any
// checks simply activates nothing this pass.
async function emitExpansionForTerminalFailures(runDir, manifest, unitId, journal) {
  const unitChecks = (manifest.checks || []).filter((c) => c.unit_id === unitId)
  for (const check of unitChecks) {
    const checkEvents = journal.filter((e) => e.check_id === check.check_id)
    if (!isCheckTerminal({ checkEvents, maxSpawnAttempts: MAX_SPAWN_ATTEMPTS })) continue
    const latestStatus = checkEvents[checkEvents.length - 1].status
    const activated = activateAfterFailure(manifest, { check_id: check.check_id, status: latestStatus })
    if (activated.length === 0) continue
    await appendChecksActivatedEvent(runDir, {
      stage: 'execution', attempt: 1, trigger_check_id: check.check_id,
      activated_check_ids: activated, timestamp: nowIso(),
    })
  }
}

// I/O: the coverage-contract v2 per-unit edge of runExecution's result-processing loop
// (Task 7). Reads this unit's check journal (absent for a v1 unit or a v2 unit the
// executor has not journaled into yet — both default to `[]`, a no-op pass) and:
//   1. emits `artifact_ready` once a PRODUCER unit's save completed (scratchLifecycle.
//      producedArtifact), even when a later value check failed (ADR 0024 decision 7);
//   2. emits `checks_activated` for any check whose retries are exhausted (ADR decision 6).
// Setup-blocking is a SEPARATE, broader pass (computeSetupBlockedUnits) — see there for why.
async function resolveLiveProducerAccount(runDir, unitId) {
  const dispatches = [
    ...await readStageDispatches(runDir, 'execution_v3'),
    ...await readStageDispatches(runDir, 'execution'),
  ]
  return resolveProducerAccountUsername({
    unitId,
    dispatches,
    laneAuth: await readJson(join(runDir, 'lane_auth.json'), null),
    events: await readEvents(runDir),
  })
}

export async function applyV2SchedulerSideEffects({
  runDir, manifest, containerDir, unitId, resolvedStatus, result,
}) {
  const journal = await readJson(unitCheckJournalPath(containerDir), [])

  const isProducer = (manifest.dependencies || []).some((d) => d.from === unitId)
  if (isProducer && producedArtifact(resolvedStatus)) {
    const fixtureName = (manifest.checks || []).find((c) => c.unit_id === unitId)?.fixture_name ?? null
    const scratchFingerprint = computeScratchFingerprint({
      unitId, fixtureName,
      envBuildIdentity: manifest.env_build_identity ?? null,
      contractVersion: manifest.coverage_contract_version ?? null,
    })
    const accountUsername = await resolveLiveProducerAccount(runDir, unitId)
    await appendArtifactReadyEvent(runDir, {
      stage: 'execution', attempt: 1, unit_id: unitId, scratch_fingerprint: scratchFingerprint, timestamp: nowIso(),
      producer_identity: buildProducerIdentity(liveProducerIdentityInput({
        manifest, unitId, accountUsername, result,
      })),
    })
  }

  await emitExpansionForTerminalFailures(runDir, manifest, unitId, journal)
}
