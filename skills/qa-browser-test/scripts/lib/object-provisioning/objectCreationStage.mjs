// skills/qa-browser-test/scripts/lib/object-provisioning/objectCreationStage.mjs
// Slice 2 of the runStage.mjs decomposition (see
// docs/2026-07-27-qa-browser-test-runstage-decomposition/). Relocated verbatim
// from runStage.mjs: the Stage 5 (object_creation) driver plus its three
// private helpers. All four are genuinely object-creation's own stage logic —
// unlike the other findings/zero-finding helpers that used to sit nearby in
// runStage.mjs (buildFindingsSectionForReport, hasAnyScenarioResult,
// findJustCompletedZeroFindingsScenario), which serve runFinalReport and
// runExecution and stayed behind (see unit-commit/findingsSummary.mjs).
//
// runObjectCreation has since been decomposed into the seven collaborators
// imported below, each a named phase of the stage. This file is now the driver
// alone: it owns the phase ORDER and nothing else.
import { readObjectsManifest } from './objectsManifest.mjs'
import { applyDecisionsOnce } from './testObjectDecisions.mjs'
import { resolveCloneRoutesOnce } from './cloneRecipe.mjs'
import { readEvents } from '../unit-commit/eventsLogger.mjs'
import { dispatchMatrixObjectCreation } from './objectMatrixDispatch.mjs'
import { applyProfileSnapshotMerge } from './objectProfileMerge.mjs'
import { applyV3FreshnessReconcile } from './objectFreshnessReconcile.mjs'
import { allManifestItems, anyItemTerminal, buildAttemptCounter, splitPendingItems } from './objectPendingSelection.mjs'
import { dispatchZeroFindingsPrompt } from './zeroFindingsPrompt.mjs'
import { dispatchObjectCreationRequests } from './objectSpawnManifest.mjs'
import { finishObjectCreation } from './objectStageCompletion.mjs'
import { beginStageWithEvent, finishStageWithEvent } from '../run-context/workflowState.mjs'
import { stageAttemptFor } from '../run-context/continuationState.mjs'
import { objectCreationMode } from '../trace/stageExecutionMode.mjs'
import { planObjectDispatch, resolveObjectLaneLimit } from './objectDispatchPlan.mjs'
import { closeObjectSessions as closeObjectSessionsDefault } from '../browser-session/objectSessionAuth.mjs'
import { advanceObjectDispatchLifecycle } from '../dispatch-control/objectDispatchLifecycle.mjs'
import { advanceAllDispatchLifecycles } from '../dispatch-control/aggregateDispatchLifecycle.mjs'
import { dispatchAggregateForClaim, underDispatchAdvanceLock } from '../dispatch-control/dispatchAdvanceLock.mjs'

const reusedFromInventory = (item) => item.reused_from_inventory === true
  || item.source === 'inventory'
  || item.feasibility?.creation_route === 'reuse'

export const isInventoryReuseOnly = (items) => items.length > 0 && items.every(reusedFromInventory)

const creatorCallsFromEvents = (events) => events
  .filter((event) => event.kind === 'object_start' && event.stage === 'object_creation')
  .map((event) => ({ object_name: event.object_name, attempt: event.attempt }))

const eventObjectKind = (event) => event.unit_kind === 'standalone_file'
  ? 'standalone_file' : 'strategy_object'
const objectKey = (kind, id) => `${kind}::${id}`

const objectSessionState = (events) => {
  const activeAttempts = {}
  const activeSessions = {}
  const priorSessions = {}
  for (const event of events) {
    if (event.kind === 'object_start') {
      const key = objectKey(eventObjectKind(event), event.id)
      activeAttempts[key] = event.attempt
      activeSessions[key] = event.session ?? null
      priorSessions[key] = event.session ?? null
    }
    const terminal = event.kind === 'object_end' || event.kind === 'object_attempt_stalled'
    const key = objectKey(eventObjectKind(event), event.id)
    if (terminal && activeAttempts[key] === event.attempt) {
      delete activeAttempts[key]
      delete activeSessions[key]
    }
  }
  return { activeIds: Object.keys(activeSessions), activeSessions, priorSessions }
}

const usedObjectSessions = (events, strategyIds) => [...new Set(events
  .filter((event) => event.kind === 'object_start' && strategyIds.has(event.id) && event.session)
  .map((event) => event.session))]

function plannedPending({ pending, objectsToCreate, events, generationFor }) {
  const standalone = pending.standaloneFiles.map((entry) => ({ ...entry, id: entry.name,
    kind: 'standalone_file', attempt: generationFor(entry.name, 'standalone_file') }))
  const strategy = pending.strategyObjects.map((entry) => ({ ...entry, id: entry.name,
    kind: 'strategy_object', attempt: generationFor(entry.name, 'strategy_object') }))
  const typedItems = [
    ...(objectsToCreate.standalone_files ?? []).map((entry) => ({ entry, kind: 'standalone_file' })),
    ...(objectsToCreate.strategy_objects ?? []).map((entry) => ({ entry, kind: 'strategy_object' })),
  ]
  const createdIds = typedItems.filter(({ entry }) => entry.created === true || entry.status === 'created')
    .map(({ entry }) => entry.name)
  const priorAttemptFinished = new Set(typedItems
    .filter(({ entry }) => ['created', 'partial', 'failed', 'out_of_scope'].includes(entry.status))
    .map(({ entry, kind }) => objectKey(kind, entry.name)))
  const sessionState = objectSessionState(events)
  const plan = planObjectDispatch({
    pending: [...standalone, ...strategy], createdIds,
    activeIds: sessionState.activeIds.filter((key) => !priorAttemptFinished.has(key)),
    activeSessions: sessionState.activeSessions, priorSessions: sessionState.priorSessions,
    laneLimit: resolveObjectLaneLimit(process.env), matrixActive: false,
  })
  return {
    standaloneFiles: plan.launches.filter((entry) => entry.kind === 'standalone_file'),
    strategyObjects: plan.launches.filter((entry) => entry.kind === 'strategy_object')
      .map((entry) => ({
        ...entry, laneNumber: plan.laneAssignments[entry.id] ?? null,
        priorSession: sessionState.priorSessions[entry.id] ?? null,
      })),
  }
}

function advanceStartedLifecycle(opts) {
  return advanceObjectDispatchLifecycle({
    runDir: opts.runDir, sessionOwnerDir: opts.sessionOwnerDir,
    ...(opts.observedAt ? { observedAt: opts.observedAt } : {}),
    ...(opts.close ? { close: opts.close } : {}),
    ...(opts.clearStagedScreenshots ? { clearScreenshots: opts.clearStagedScreenshots } : {}),
  })
}

function advanceStartedLifecycles(opts) {
  const advance = opts.advanceDispatchFences ?? advanceAllDispatchLifecycles
  return advance({
    runDir: opts.runDir, sessionOwnerDir: opts.sessionOwnerDir,
    advanceObjectLifecycle: () => advanceStartedLifecycle(opts),
  })
}

async function runStartedObjectCreation(state, opts) {
  const manifest = await resolveCloneRoutesOnce(opts.runDir, await applyDecisionsOnce(opts.runDir, await readObjectsManifest(opts.runDir)))
  if (!manifest) return finishObjectCreation(state, {
    runDir: opts.runDir, anyCreated: false, skippedReason: 'objects_to_create.json not found',
  })
  const aggregate = await dispatchAggregateForClaim(opts.runDir, opts.dispatchAdvanceClaim, opts.aggregateDispatchOutcome, () => advanceStartedLifecycles(opts))
  if ((aggregate.termination_required ?? []).length > 0) return state
  const lifecycle = aggregate.object_creation ?? { active: [] }
  const matrixActive = manifest.schema_version === 'sub-object-v1' && lifecycle.active.length > 0
  if (matrixActive) return state
  const matrixResult = await dispatchMatrixObjectCreation(state, opts, manifest)
  if (matrixResult) return matrixResult
  const merged = await applyProfileSnapshotMerge(opts.runDir, manifest)
  let objectsToCreate = await applyV3FreshnessReconcile(opts.runDir, merged)
  objectsToCreate = await readObjectsManifest(opts.runDir) ?? objectsToCreate
  const events = await readEvents(opts.runDir)
  const creatorCalls = creatorCallsFromEvents(events)
  const { attemptCount, generationFor } = buildAttemptCounter(events)
  const pending = splitPendingItems(objectsToCreate, attemptCount)
  const dispatchable = plannedPending({ pending, objectsToCreate, events, generationFor })
  if (dispatchable.standaloneFiles.length > 0 || dispatchable.strategyObjects.length > 0) {
    const calls = [...dispatchable.standaloneFiles, ...dispatchable.strategyObjects]
      .map((item) => ({ object_name: item.name, attempt: generationFor(item.name, item.kind) }))
    const staged = await beginStageWithEvent(state.task, state.run, 'object_creation', {
      runDir: opts.runDir, stageDetails: objectCreationMode({ creatorCalls: calls }),
      attempt: stageAttemptFor(state.task, 'object_creation'),
    })
    return dispatchObjectCreationRequests({ ...state, task: staged.task, run: staged.run }, opts, {
      ...dispatchable, generationFor,
    })
  }
  const allItems = allManifestItems(objectsToCreate)
  const reuseOnly = isInventoryReuseOnly(allItems) && creatorCalls.length === 0
  const anyCreated = anyItemTerminal(allItems)
  if (anyCreated) await dispatchZeroFindingsPrompt(opts.runDir, allItems)
  const strategyCount = objectsToCreate.strategy_objects?.length ?? 0
  if (anyCreated && !reuseOnly && strategyCount > 0) {
    const closeObjectSessions = opts.closeObjectSessions ?? closeObjectSessionsDefault
    const sessions = usedObjectSessions(events, new Set((objectsToCreate.strategy_objects ?? []).map((item) => item.name)))
    const laneCount = sessions.length || (strategyCount === 1 ? 1 : Math.min(resolveObjectLaneLimit(process.env), strategyCount))
    await closeObjectSessions({
      runDir: opts.runDir, laneCount,
      sessionOwnerDir: opts.sessionOwnerDir,
      ...(sessions.length > 0 ? { sessions } : {}),
    })
  }
  return finishObjectCreation(state, {
    runDir: opts.runDir, anyCreated, skippedReason: 'No pending items in objects_to_create.json',
    objectsManifest: objectsToCreate, creatorCalls, reuseOnly,
  })
}

async function runObjectCreationClaimed(state, opts) {
  const stageStatus = state.task.stages.object_creation.status
  if (stageStatus === 'completed' || stageStatus === 'skipped') return state
  const stageDetails = objectCreationMode()
  const started = await beginStageWithEvent(state.task, state.run, 'object_creation', {
    runDir: opts.runDir, stageDetails, attempt: stageAttemptFor(state.task, 'object_creation'),
  })
  const startedState = { ...state, task: started.task, run: started.run }
  try {
    return await runStartedObjectCreation(startedState, opts)
  } catch (error) {
    if (error?.type === 'SpawnSignal') throw error
    await finishStageWithEvent(started.task, started.run, 'object_creation', {
      runDir: opts.runDir, stageDetails, attempt: stageAttemptFor(started.task, 'object_creation'),
    })
    throw error
  }
}

export function runObjectCreation(state, opts) {
  return underDispatchAdvanceLock(opts.runDir, opts.dispatchAdvanceClaim, (claim) =>
    runObjectCreationClaimed(state, { ...opts, dispatchAdvanceClaim: claim }))
}
