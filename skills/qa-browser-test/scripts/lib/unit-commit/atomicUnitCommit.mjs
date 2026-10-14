import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import {
  attemptScratchDir, objectContainerDir, scenarioContainerDir,
  unitMetaPath, unitResultPath,
} from './unitContainer.mjs'
import { reconcileFromDisk } from './reconciler.mjs'
import { aggregateRunUsage } from '../run-reporting/runUsageAggregator.mjs'
import { estimateUnitUsage } from '../run-reporting/usageEstimator.mjs'
import { withCommitLock } from './commitLock.mjs'
import { assertRunV2Manifest } from './runV2Guard.mjs'
import { resolveCanonicalResult } from './commitCanonicalResult.mjs'
import { canonicalizeUnitErrors, projectAndPersistResult } from './commitResultProjection.mjs'
import { mirrorObjectStatus, mirrorFindingsSyncedFiles } from './commitObjectManifestSync.mjs'
import { commitFindings } from './commitFindingsPhase.mjs'
import { appendUnitEndEvent } from './commitUnitEvents.mjs'
import { buildUnitMeta } from './unitMetaBuilder.mjs'
import { objectEventClocks, resolveUnitDispatchStartedAt } from './objectEventClocks.mjs'
import { traceUnitCommit } from '../trace/unitTrace.mjs'
import { readEvents } from './eventsLogger.mjs'
import { assertAttemptOwnsLatestStart } from './unitLifecycleOwnership.mjs'
import { normalizeScenarioResultStatus } from '../scenario-execution/scenarioStatus.mjs'
import { SUBSCRIPTION_NAVIGATION_CONTRACT_VERSION } from '../scenario-execution/librarySubscriptionNavigation.mjs'
import { subscriptionNavigationEvidenceVerified } from './subscriptionNavigationEvidence.mjs'
import { commitCheckLocked } from './atomicCheckCommit.mjs'
import { SESSION_OWNER_DIR } from '../browser-session/sessionOwnerDir.mjs'
import { commitUnitScreenshots } from './commitScreenshotPhase.mjs'
import { recordKnownAbsence } from '../run-context/knownAbsenceStore.mjs'
import { provenAbsenceProof } from '../scenario-execution/provenAbsence.mjs'
import { readScenarioCommitDeclarations } from './scenarioCommitDeclarations.mjs'
import { commitBehavioralEvidenceReceipt } from '../exploration/behavioralCandidateEvidence.mjs'
import { commitPlannedActiveReceipt, freezePlannedResult,
  readExactTerminalEvent } from './plannedActiveReceipt.mjs'
const unitContainerDir = (runDir, kind, unitId) => kind === 'object'
  ? objectContainerDir(runDir, unitId)
  : scenarioContainerDir(runDir, unitId)
export { resolveUnitDispatchStartedAt }
/** Pure: executor completion wins when parseable; otherwise use the observed output instant. */
export function resolveAuthoritativeCompletedAt(result, admittedCompletedAt) {
  return Number.isFinite(Date.parse(String(result?.completed_at ?? '')))
    ? result.completed_at
    : admittedCompletedAt
}
function resolveAtomicRetryIdentity(attempt, generation) {
  if (attempt !== undefined && generation !== undefined && attempt !== generation) {
    const error = new Error(`RETRY_IDENTITY_MISMATCH: attempt ${attempt} does not match generation ${generation}`)
    error.code = 'RETRY_IDENTITY_MISMATCH'
    throw error
  }
  return attempt ?? generation ?? 1
}
export async function commitUnit({ runDir, kind, unitId, agentName, agentRuntime, fallbackUsed = false, attempt, generation, parallel = false, outputPath, sessionOwnerDir = SESSION_OWNER_DIR, _appendUnitEndEvent = appendUnitEndEvent, _recordKnownAbsence = recordKnownAbsence }) {
  const retry = resolveAtomicRetryIdentity(attempt, generation)
  if (kind === 'auxiliary') {
    const { commitAuxiliaryResult } = await import('../execution-control/auxiliaryCommit.mjs')
    return commitAuxiliaryResult({
      runDir, auxId: unitId, generation: retry, resultFile: outputPath, sessionOwnerDir,
    })
  }
  return withCommitLock(runDir, (commitClaim) => commitUnitLocked({
    runDir, kind, unitId, agentName, agentRuntime, fallbackUsed,
    attempt: retry, generation: retry, parallel, outputPath, sessionOwnerDir,
    appendTerminalEvent: _appendUnitEndEvent, recordAbsence: _recordKnownAbsence, commitClaim,
  }))
}
// coverage-contract v2 (Task 6): the atomic MARK-CHECK commit boundary — reuses commitUnit's
// lock-then-write pattern, scoped to a single check-state-transition event instead of a
// whole unit. Called once per journaled check event during a unit's execution (many times
// per unit); commitUnit (above) remains the once-per-unit final result.json boundary and
// picks up whatever the journal has accumulated by then (see commitUnitLocked below).
//
// appendCheckEvent enforces generation-fencing and terminal-evidence sufficiency/redaction
// BEFORE anything is written — a rejected append (stale generation, unknown status, missing
// evidence) throws and leaves the on-disk journal completely untouched.
export async function commitCheck({ runDir, kind = 'scenario', unitId, checkId, status, checkKind = 'value', attempt, generation, evidence = null }) {
  const retry = resolveAtomicRetryIdentity(attempt, generation)
  return withCommitLock(runDir, () => commitCheckLocked({
    runDir, kind, unitId, checkId, status, checkKind,
    attempt: retry, generation: retry, evidence,
  }))
}
// The per-unit usage sidecar and the run-wide aggregate that follows it. Last writes of the
// commit: both are derived from artifacts every earlier phase has already persisted.
async function writeUsageSidecars({ runDir, kind, unitId, usagePath }) {
  const model = process.env.QA_BROWSER_MODEL_ID ?? 'claude-opus-4-7'
  await writeJsonAtomic(join(runDir, usagePath), await estimateUnitUsage({ runDir, kind, unitId, model }))
  const usage = await aggregateRunUsage({ runDir })
  await writeJsonAtomic(join(runDir, 'run_usage.json'), usage.canonical)
}
async function normalizeCommittedResult({ runDir, kind, result, containerDir, dispatchedScenario }) {
  const evidenceVerified = kind === 'scenario'
    && result?.subscription_navigation?.contract_version === SUBSCRIPTION_NAVIGATION_CONTRACT_VERSION
    ? await subscriptionNavigationEvidenceVerified({ runDir, containerDir, result })
    : false
  const normalized = kind === 'scenario'
    ? normalizeScenarioResultStatus(result, dispatchedScenario, { evidenceVerified })
    : result
  if (JSON.stringify(normalized) !== JSON.stringify(result)) {
    await writeJsonAtomic(join(containerDir, 'result.json'), normalized)
  }
  return normalized
}
async function buildCommittedMeta({ runDir, containerDir, kind, unitId, attempt, agentName, agentRuntime, fallbackUsed, result, findings, screenshotsCount, completedAt, admittedCompletedAt }) {
  const priorMeta = await readJson(unitMetaPath(containerDir), null)
  const sameAttempt = priorMeta?.attempt === attempt
  const events = await readEvents(runDir)
  const observedDispatchStart = resolveUnitDispatchStartedAt(events, { kind, unitId, attempt })
  const dispatchStartedAt = sameAttempt
    ? (priorMeta.orchestrator_started_at ?? observedDispatchStart)
    : observedDispatchStart
  const commitEndedAt = sameAttempt && priorMeta.orchestrator_completed_at
    ? priorMeta.orchestrator_completed_at
    : completedAt
  return buildUnitMeta({
    kind, unitId, agentName, agentRuntime, fallbackUsed, attempt, result,
    priorMeta, findings, screenshotsCount, writtenAt: commitEndedAt,
    dispatchStartedAt, commitEndedAt, admittedCompletedAt,
    ...objectEventClocks(events, { kind, unitId, attempt }),
  })
}

async function recordCommittedProvenAbsence({ runDir, containerDir, kind, unitId, dispatchedScenario, recordAbsence }) {
  if (kind !== 'scenario') return
  const result = await readJson(unitResultPath(containerDir), null)
  const proof = provenAbsenceProof(dispatchedScenario, result)
  if (proof) await recordAbsence(runDir, proof)
}
async function publishTerminalState({
  runDir, containerDir, kind, unitId, attempt, objectStatus, result,
  completedAt, canonicalResultSha256, dispatchedScenario, appendTerminalEvent, recordAbsence,
}) {
  await recordCommittedProvenAbsence({
    runDir, containerDir, kind, unitId, dispatchedScenario, recordAbsence,
  })
  await appendTerminalEvent({
    runDir, kind, unitId, attempt, objectStatus, result, completedAt, canonicalResultSha256,
  })
}

// Fail closed on the run-scoped v2 manifest before any scenario or object write. The phases
// are ordered: validate/promote, mirror object status, publish proven absence, append the end,
// reconcile, then write
// meta and usage. No terminal event may describe state that its canonical store lacks.
async function commitUnitLocked({ runDir, kind, unitId, agentName, agentRuntime, fallbackUsed, attempt, generation, parallel = false, outputPath, sessionOwnerDir, appendTerminalEvent, recordAbsence, commitClaim }) {
  await assertRunV2Manifest(runDir, { unitId })
  await assertAttemptOwnsLatestStart({ runDir, kind, unitId, attempt })
  const containerDir = unitContainerDir(runDir, kind, unitId)
  await mkdir(containerDir, { recursive: true })
  const admitted = await resolveCanonicalResult({ runDir, kind, unitId, generation, containerDir, outputPath, sessionOwnerDir })
  const { result, hasComponents, objectStatus, admittedPath, admittedCompletedAt, behavioralAuthority,
    behavioralEvidence } = admitted
  const declarations = await readScenarioCommitDeclarations({ runDir, kind, unitId, generation })
  const committedResult = await normalizeCommittedResult({ runDir, kind, result, containerDir, dispatchedScenario: declarations.normalization })
  const authoritativeCompletedAt = resolveAuthoritativeCompletedAt(committedResult, admittedCompletedAt)
  const canonicalErrors = canonicalizeUnitErrors(committedResult, unitId)
  const projectedResult = await projectAndPersistResult({ runDir, containerDir, kind, unitId,
    generation, result: committedResult, canonicalErrors, behavioralAuthority })
  if (kind === 'object') await mirrorObjectStatus({ runDir, unitId, result, objectStatus, canonicalErrors, attempt, hasComponents })
  const run = await readJson(join(runDir, 'run.json'), null)
  const findings = await commitFindings({ containerDir, stRunDir: run?.strategy_test_run_dir,
    unitId, generation, result: projectedResult, commitClaim })
  const finalResult = findings.result ?? projectedResult
  if (kind === 'object' && findings.findingsSynced.length > 0)
    await mirrorFindingsSyncedFiles({ runDir, unitId, findingsSynced: findings.findingsSynced })
  const { screenshotsCount } = await commitUnitScreenshots({
    sessionOwnerDir, runDir, kind, unitId, generation, admittedPath, parallel, projectedResult: finalResult,
    behavioralEvidence,
  })
  const evidenceResult = await readJson(unitResultPath(containerDir), finalResult)
  await commitBehavioralEvidenceReceipt({ runDir, kind, unitId, generation,
    result: evidenceResult, behavioralAuthority, behavioralEvidence })
  const frozen = await freezePlannedResult({
    runDir, kind, unitId, generation, result: evidenceResult,
  })
  await publishTerminalState({ runDir, containerDir, kind, unitId, attempt, objectStatus, result: finalResult,
    completedAt: authoritativeCompletedAt,
    canonicalResultSha256: frozen.resultDigest,
    dispatchedScenario: declarations.authoritative, appendTerminalEvent, recordAbsence })
  const terminalEvent = await readExactTerminalEvent({
    runDir, kind, unitId, generation, resultDigest: frozen.resultDigest,
  })
  const meta = await buildCommittedMeta({ runDir, containerDir, kind, unitId, attempt,
    agentName, agentRuntime, fallbackUsed,
    result: finalResult, findings, screenshotsCount, completedAt: authoritativeCompletedAt,
    admittedCompletedAt })
  await writeJsonAtomic(unitMetaPath(containerDir), meta)
  await commitPlannedActiveReceipt({ runDir, kind, unitId, generation,
    frozenResult: frozen.result, resultDigest: frozen.resultDigest, terminalEvent, meta })
  await reconcileFromDisk(runDir, { commitClaim, activeUnit: { kind, unitId, generation } })
  await writeUsageSidecars({ runDir, kind, unitId, usagePath: meta.usage_path })
  await traceUnitCommit(runDir, { kind, unitId })
  return { meta, findingsSynced: findings.findingsSynced, admittedPath, admittedCompletedAt, authoritativeCompletedAt }
}
