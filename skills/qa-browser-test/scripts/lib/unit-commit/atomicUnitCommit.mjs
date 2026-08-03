import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { readJson, writeJsonAtomic, nowIso } from '../../../../../lib/json-io.mjs'
import { objectContainerDir, scenarioContainerDir, unitMetaPath, unitCheckJournalPath } from './unitContainer.mjs'
import { reconcileFromDisk } from './reconciler.mjs'
import { auditScreenshots } from './screenshotAuditor.mjs'
import { aggregateRunUsage } from '../run-reporting/runUsageAggregator.mjs'
import { estimateUnitUsage } from '../run-reporting/usageEstimator.mjs'
import { withCommitLock } from './commitLock.mjs'
import { appendCheckEvent, isUnitBlockedBySetup } from '../coverage-contract/checkJournal.mjs'
import { assertRunV2Manifest } from './runV2Guard.mjs'
import { resolveCanonicalResult } from './commitCanonicalResult.mjs'
import { canonicalizeUnitErrors, projectAndPersistResult } from './commitResultProjection.mjs'
import { mirrorObjectStatus, mirrorFindingsSyncedFiles } from './commitObjectManifestSync.mjs'
import { commitFindings } from './commitFindingsPhase.mjs'
import { appendUnitEndEvent } from './commitUnitEvents.mjs'
import { buildUnitMeta } from './unitMetaBuilder.mjs'
import { traceUnitCommit } from '../trace/unitTrace.mjs'
import { readEvents } from './eventsLogger.mjs'
import { normalizeScenarioResultStatus } from '../scenario-execution/scenarioStatus.mjs'
import { SUBSCRIPTION_NAVIGATION_CONTRACT_VERSION } from '../scenario-execution/librarySubscriptionNavigation.mjs'
import { subscriptionNavigationEvidenceVerified } from './subscriptionNavigationEvidence.mjs'

const unitContainerDir = (runDir, kind, unitId) => kind === 'object'
  ? objectContainerDir(runDir, unitId)
  : scenarioContainerDir(runDir, unitId)

/** Pure: the dispatch timestamp for this exact unit generation. */
export function resolveUnitDispatchStartedAt(events, { kind, unitId, attempt }) {
  const eventKind = kind === 'object' ? 'object_start' : 'scenario_start'
  const matching = (Array.isArray(events) ? events : []).filter((event) => (
    event?.kind === eventKind && event.id === unitId && event.attempt === attempt
    && Number.isFinite(Date.parse(String(event.timestamp ?? '')))
  ))
  return matching[matching.length - 1]?.timestamp ?? null
}

export async function commitUnit({ runDir, kind, unitId, agentName, agentRuntime, fallbackUsed = false, attempt = 1, generation = 1, parallel = false }) {
  return withCommitLock(runDir, () => commitUnitLocked({ runDir, kind, unitId, agentName, agentRuntime, fallbackUsed, attempt, generation, parallel }))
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
export async function commitCheck({ runDir, kind = 'scenario', unitId, checkId, status, checkKind = 'value', attempt = 1, generation = 1, evidence = null }) {
  return withCommitLock(runDir, () => commitCheckLocked({ runDir, kind, unitId, checkId, status, checkKind, attempt, generation, evidence }))
}

async function commitCheckLocked({ runDir, kind, unitId, checkId, status, checkKind, attempt, generation, evidence }) {
  // Review follow-up (fix A2, Task 3): fail closed on a v2 run with no readable frozen
  // manifest BEFORE any of this function's own writes — mkdir, the check journal append,
  // result.json rewrite. Without this, the manifest guard happens only much later in
  // commitUnitLocked's reconcileFromDisk, by which point check_journal.json is already
  // written — a genuine mutation-before-guard bug.
  await assertRunV2Manifest(runDir, { unitId })

  const containerDir = unitContainerDir(runDir, kind, unitId)
  await mkdir(containerDir, { recursive: true })

  const journalPath = unitCheckJournalPath(containerDir)
  const journal = await readJson(journalPath, [])
  // Throws BEFORE any write on rejection (stale generation / bad status / insufficient
  // terminal evidence) — atomicity means a rejected append never touches disk.
  const nextJournal = appendCheckEvent(journal, { check_id: checkId, status, kind: checkKind, attempt, generation, evidence })
  await writeJsonAtomic(journalPath, nextJournal)

  return { journal: nextJournal, unit_blocked: isUnitBlockedBySetup(nextJournal) }
}

// The per-unit usage sidecar and the run-wide aggregate that follows it. Last writes of the
// commit: both are derived from artifacts every earlier phase has already persisted.
async function writeUsageSidecars({ runDir, kind, unitId, usagePath }) {
  const model = process.env.QA_BROWSER_MODEL_ID ?? 'claude-opus-4-7'
  await writeJsonAtomic(join(runDir, usagePath), await estimateUnitUsage({ runDir, kind, unitId, model }))
  const usage = await aggregateRunUsage({ runDir })
  await writeJsonAtomic(join(runDir, 'run_usage.json'), usage.canonical)
}

async function normalizeCommittedResult({ runDir, kind, unitId, result, containerDir }) {
  const task = kind === 'scenario' ? await readJson(join(runDir, 'task.json'), null) : null
  const dispatchedScenario = task?.scenarios?.find((scenario) => scenario?.id === unitId)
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

// Review follow-up (fix A2, Task 3): commitUnitLocked fails closed on a v2 run with no
// readable frozen manifest BEFORE any of its own writes — mkdir, attempt promotion, the
// result.json rewrite, object status, events, findings. Without this, reconcileFromDisk's
// OWN guard (unit-commit/reconciler.mjs) still catches the same condition, but only at the
// very end of the commit, by which point events.jsonl already has a scenario_end/object_end
// appended and result.json may already have been rewritten — a genuine mutation-before-guard
// bug.
//
// Final-review finding 2: the signal is RUN-scoped (runV2Guard.mjs), not `isV2UnitId(unitId)`.
// An OBJECT commit's unitId is an object/page name and is never v2-shaped by construction, so
// a unit-id-only signal skipped object commits entirely — they mutated the objects manifest
// (commitObjectManifestSync.mjs) and appended object_end before reconcileFromDisk finally
// threw, leaving an entry marked terminal with no meta.json, i.e. re-dispatched against an
// already-created object. C2.6's component-scoped object retries make that reachable.
//
// The phases below are ordered, and the order is load-bearing: the manifest guard precedes
// every write; the result is validated (and an attempt promoted) before the first mutation;
// the objects-manifest status mirror lands before object_end, so no event ever describes an
// entry the manifest has not yet been told about; and meta.json is written only once
// reconcileFromDisk has settled the run's derived state.
async function commitUnitLocked({ runDir, kind, unitId, agentName, agentRuntime, fallbackUsed, attempt, generation, parallel = false }) {
  await assertRunV2Manifest(runDir, { unitId })

  const containerDir = unitContainerDir(runDir, kind, unitId)
  await mkdir(containerDir, { recursive: true })

  const { result, hasComponents, objectStatus } = await resolveCanonicalResult({ runDir, kind, unitId, generation, containerDir })
  const committedResult = await normalizeCommittedResult({ runDir, kind, unitId, result, containerDir })
  const canonicalErrors = canonicalizeUnitErrors(committedResult, unitId)
  await projectAndPersistResult({ runDir, containerDir, kind, unitId, result: committedResult, canonicalErrors })
  if (kind === 'object') {
    await mirrorObjectStatus({ runDir, unitId, result, objectStatus, canonicalErrors, attempt, hasComponents })
  }

  const run = await readJson(join(runDir, 'run.json'), null)
  const findings = await commitFindings({ containerDir, stRunDir: run?.strategy_test_run_dir, unitId, generation })
  if (kind === 'object' && findings.findingsSynced.length > 0) {
    await mirrorFindingsSyncedFiles({ runDir, unitId, findingsSynced: findings.findingsSynced })
  }

  await appendUnitEndEvent({ runDir, kind, unitId, attempt, objectStatus, result: committedResult })
  const { moved: screenshotsCount } = await auditScreenshots(runDir, { kind, name: unitId }, { parallel })
  await reconcileFromDisk(runDir, { locked: true })

  const priorMeta = await readJson(unitMetaPath(containerDir), null)
  const sameAttempt = priorMeta?.attempt === attempt
  const observedDispatchStart = resolveUnitDispatchStartedAt(await readEvents(runDir), { kind, unitId, attempt })
  const dispatchStartedAt = sameAttempt
    ? (priorMeta.orchestrator_started_at ?? observedDispatchStart)
    : observedDispatchStart
  const commitEndedAt = sameAttempt && priorMeta.orchestrator_completed_at
    ? priorMeta.orchestrator_completed_at
    : nowIso()
  const meta = buildUnitMeta({
    kind, unitId, agentName, agentRuntime, fallbackUsed, attempt, result: committedResult,
    priorMeta, findings, screenshotsCount, writtenAt: commitEndedAt,
    dispatchStartedAt, commitEndedAt,
  })
  await writeJsonAtomic(unitMetaPath(containerDir), meta)
  await writeUsageSidecars({ runDir, kind, unitId, usagePath: meta.usage_path })

  // B2's per-unit trace record, LAST — it derives every field from meta.json and
  // the usage sidecar, both of which the two lines above have only just written.
  // Anywhere earlier it would source nothing and record a container-shaped hole.
  await traceUnitCommit(runDir, { kind, unitId })

  return { meta, findingsSynced: findings.findingsSynced }
}
