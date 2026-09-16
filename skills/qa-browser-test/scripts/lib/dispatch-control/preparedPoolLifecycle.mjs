import { utimes } from 'node:fs/promises'
import { writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { appendEvent, readEvents } from '../unit-commit/eventsLogger.mjs'
import { assessCommitResult } from '../unit-commit/commitResultValidation.mjs'
import { deriveSessionName } from '../browser-session/sessionName.mjs'
import { validatePreparedBatch } from '../batch/preparedBatch.mjs'
import { resolveLaneCount } from '../environment/envParser.mjs'
import { loadDotenv, mergeConfig } from '../../../../../lib/env.mjs'
import { assertManagedRequestOutputPath } from '../unit-commit/unitContainer.mjs'
import { clearStagedScreenshots, screenshotHopPaths } from '../unit-commit/screenshotHop.mjs'
import {
  activeStageDispatchRecords, pendingStalledStageDispatchRecords,
} from './recordedStageLifecycle.mjs'
import {
  evaluateTerminationFence, inspectExistingTerminationFence,
} from './terminationFence.mjs'
import { observeOutput } from './outputObservation.mjs'
import { advanceDispatchPool } from './advanceDispatchPool.mjs'
import { persistPreparedPoolWait, poolWaitClock } from '../coverage-contract/schedulerWaitPersist.mjs'
import { resolveStall } from './stallResolution.mjs'
import {
  appendCommitPending, pendingTerminalRecords, transitionCoordinate,
} from './dispatchTransitionRecovery.mjs'

export function preparedLifecycleRequests(record) {
  return (record?.requests ?? []).map((request) => ({
    ...request, stage: 'execution', unit_kind: 'scenario',
    session_owner_dir: record.session_owner_dir,
  }))
}

export function activePreparedRequests(record, events) {
  return activeStageDispatchRecords(preparedLifecycleRequests(record), events)
}

export function validatePreparedPoolRecord(runDir, record, activeRequests) {
  validatePreparedBatch(record)
  for (const request of activeRequests) {
    assertManagedRequestOutputPath(runDir, 'scenario', request)
  }
}

async function observeRequests(requests, events, observedAt) {
  const starts = new Map(events.filter((event) => event.kind === 'scenario_start')
    .map((event) => [event.id, event]))
  const observations = {}
  for (const request of requests) {
    const started = starts.get(request.unit_id)
    if (!started) continue
    observations[request.unit_id] = await observeOutput({
      outputPath: request.output_path, dispatchedAt: started.timestamp, observedAt,
      fenceByDispatch: true, validate: (result) => assessCommitResult(result, 'scenario'),
    })
  }
  return observations
}

async function closeOne({
  runDir, request, close, observedAt, sessionOwnerDir,
  clearScreenshots = clearStagedScreenshots,
}) {
  const session = request.lane ?? deriveSessionName(runDir)
  const closed = await close({ session, sessionOwnerDir })
  if (!closed.ok || !closed.gone) {
    const error = new Error(`SESSION_NOT_GONE: ${session} must be verified gone before retry`)
    error.code = 'SESSION_NOT_GONE'
    throw error
  }
  await appendEvent(runDir, {
    kind: 'scenario_attempt_stalled', stage: 'execution', id: request.unit_id,
    scenario_id: request.unit_id, attempt: request.generation, timestamp: observedAt,
  })
  const { writeDir } = screenshotHopPaths({
    sessionOwnerDir, runDir, kind: 'scenario', unitId: request.unit_id,
  })
  await clearScreenshots({ writeDir })
}

async function closeStalled(input, requests, actions) {
  const byId = new Map(requests.map((request) => [request.unit_id, request]))
  for (const action of actions) {
    await closeOne({ ...input, request: byId.get(action.unit_id) })
  }
}

async function commitOne({ runDir, request, commit, sessionOwnerDir }) {
  await commit({
    runDir, kind: 'scenario', unitId: request.unit_id,
    attempt: request.generation, generation: request.generation,
    parallel: true, outputPath: request.output_path, sessionOwnerDir,
  })
}

async function commitValid(input, requests, commits) {
  const byId = new Map(requests.map((request) => [request.unit_id, request]))
  for (const action of commits) {
    const request = byId.get(action.unit_id)
    await appendCommitPending(input.runDir, request, input.observedAt)
    await commitOne({ ...input, request })
  }
}

async function commitExhausted(input, requests, exhausted) {
  const byId = new Map(requests.map((request) => [request.unit_id, request]))
  for (const action of exhausted) {
    const request = byId.get(action.unit_id)
    await writeJsonAtomic(request.output_path, action.syntheticResult)
    const instant = new Date(input.observedAt)
    await utimes(request.output_path, instant, instant)
    await commitOne({ ...input, request })
  }
}

async function terminationStates(runDir, requests, decision, observedAt) {
  const byId = new Map(requests.map((request) => [request.unit_id, request]))
  const states = {}
  for (const action of decision.termination_required) {
    const record = byId.get(action.identity.unit_id)
    states[record.unit_id] = await evaluateTerminationFence({ runDir, record, requestedAt: observedAt })
  }
  return states
}

async function existingTerminationStates(runDir, requests, observedAt) {
  const states = {}
  for (const record of requests) {
    const state = await inspectExistingTerminationFence({ runDir, record, requestedAt: observedAt })
    if (state) states[record.unit_id] = state
  }
  return states
}

async function recoverStalled(input, requests, events) {
  const pending = pendingStalledStageDispatchRecords(requests, events)
  const retries = []
  const exhausted = []
  for (const request of pending) {
    const { writeDir } = screenshotHopPaths({
      sessionOwnerDir: input.sessionOwnerDir, runDir: input.runDir,
      kind: 'scenario', unitId: request.unit_id,
    })
    await (input.clearScreenshots ?? clearStagedScreenshots)({ writeDir })
    const action = resolveStall({
      observation: { kind: 'stalled' }, attempt: request.generation, maxAttempts: 3,
      unit: request.unit ?? { id: request.unit_id },
    })
    if (action.kind === 'retry') retries.push({ ...request, generation: action.nextGeneration })
    if (action.kind === 'exhausted') exhausted.push({ ...request, syntheticResult: action.syntheticResult })
  }
  return { pending, retries, exhausted }
}

export async function advancePreparedPool(input) {
  const { runDir, observedAt, laneLimit, record } = input
  const events = await readEvents(runDir)
  const requests = preparedLifecycleRequests(record)
  const recovery = await recoverStalled(input, requests, events)
  const terminalRecovery = pendingTerminalRecords(requests, events)
  const recoveringIds = new Set([
    ...recovery.pending, ...terminalRecovery,
  ].map((request) => request.unit_id))
  const liveRequests = requests.filter((request) => !recoveringIds.has(request.unit_id))
  const observations = await observeRequests(liveRequests, events, observedAt)
  const configuredLimit = record.lane_mode === 'parallel'
    ? resolveLaneCount(mergeConfig(process.env, loadDotenv()))
    : 1
  const existing = await existingTerminationStates(runDir, liveRequests, observedAt)
  const context = { requests: liveRequests, events, observations, laneLimit: laneLimit ?? configuredLimit, ...poolWaitClock(events, observedAt) }
  const preliminary = advanceDispatchPool({ ...context, terminations: existing })
  const terminations = await terminationStates(runDir, liveRequests, preliminary, observedAt)
  const decision = advanceDispatchPool({ ...context, terminations: { ...terminations, ...existing } })
  await persistPreparedPoolWait(runDir, decision.wait, observedAt)
  await commitValid(input, liveRequests, decision.commits)
  await closeStalled(input, liveRequests, [...decision.retries, ...decision.exhausted])
  await commitExhausted(input, liveRequests, decision.exhausted)
  await commitExhausted(input, recovery.exhausted, recovery.exhausted)
  const recoveredRetries = recovery.retries.map(({ unit_id, generation }) => ({ unit_id, generation }))
  const recoveredExhausted = recovery.exhausted.map(({ unit_id, syntheticResult }) => ({ unit_id, syntheticResult }))
  const available = Math.max(0, (laneLimit ?? configuredLimit) - decision.active.length)
  const launches = decision.termination_required.length > 0 ? []
    : [...recovery.retries, ...decision.launches].slice(0, available)
  const result = {
    ...decision, launches,
    commits: [...terminalRecovery.map((request) => request.unit_id), ...decision.commits],
    retries: [...recoveredRetries, ...decision.retries],
    exhausted: [...recoveredExhausted, ...decision.exhausted],
  }
  const byId = new Map(requests.map((request) => [request.unit_id, request]))
  const coordinates = [
    ...terminalRecovery.map((request) => transitionCoordinate(request, 'commits')),
    ...recovery.retries.map((request) => transitionCoordinate(byId.get(request.unit_id), 'retries')),
    ...recovery.exhausted.map((request) => transitionCoordinate(request, 'exhausted')),
    ...decision.commits.map((request) => transitionCoordinate(request, 'commits')),
    ...decision.retries.map((request) => transitionCoordinate(byId.get(request.unit_id), 'retries')),
    ...decision.exhausted.map((request) => transitionCoordinate(request, 'exhausted')),
  ]
  Object.defineProperty(result, 'transition_coordinates', { value: coordinates, enumerable: false })
  return result
}
