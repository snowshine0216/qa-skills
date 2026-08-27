import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { withCommitLock } from './commitLock.mjs'
import { canonicalResultSha256, resolveCurrentGenerationState } from './currentGenerationFence.mjs'
import { appendEvent, readEvents } from './eventsLogger.mjs'
import { attemptScratchDir, scenarioContainerDir, unitMetaPath, unitResultPath } from './unitContainer.mjs'

function fenceError(code, detail) {
  const error = new Error(`${code}: ${detail}`)
  error.code = code
  return error
}

const appendSyntheticEvent = (runDir, event) => appendEvent(runDir, {
  stage: 'execution', id: event.scenario_id, ...event,
}, { locked: true })

function assertSyntheticGenerationFence(events, { unitId, generation, canonicalResult, result }) {
  const realStarts = events.filter((event) => (
    event?.kind === 'scenario_start' && event?.stage === 'execution'
    && (event?.id ?? event?.scenario_id) === unitId
  ))
  const expected = realStarts.length + 1
  if (generation !== expected) {
    throw fenceError(
      'SYNTHETIC_GENERATION_MISMATCH',
      `scenario ${unitId} generation ${generation} must be ${expected}`,
    )
  }
  const { active, committedSha256 } = resolveCurrentGenerationState(events, 'scenario', unitId)
  if (active?.kind === 'scenario_synthetic_start' && active.attempt === generation) {
    if (active.intent_result_sha256 !== canonicalResultSha256(result)) {
      throw fenceError('SYNTHETIC_INTENT_MISMATCH', `scenario ${unitId} recovery payload changed`)
    }
    return
  }
  if (active) {
    throw fenceError('SYNTHETIC_ATTEMPT_ACTIVE', `scenario ${unitId} still has an active attempt`)
  }
  if (committedSha256 && canonicalResultSha256(canonicalResult) !== committedSha256) {
    throw fenceError(
      'SYNTHETIC_CANONICAL_FENCE_MISMATCH',
      `scenario ${unitId} canonical bytes are stale`,
    )
  }
}

async function commitSyntheticScenarioLocked({
  runDir, scenario, result, meta, generation, recordedAt, _afterSyntheticStart,
}) {
  const unitId = scenario.id
  const containerDir = scenarioContainerDir(runDir, unitId)
  const priorResult = await readJson(unitResultPath(containerDir), null)
  const events = await readEvents(runDir, { strict: true })
  assertSyntheticGenerationFence(events, {
    unitId, generation, canonicalResult: priorResult, result,
  })
  const attemptPath = join(containerDir, 'attempts', String(generation), 'result.json')
  const scratchDir = attemptScratchDir(runDir, 'scenario', unitId, generation)
  await mkdir(scratchDir, { recursive: true })
  await writeJsonAtomic(join(scratchDir, 'dispatched_scenario.json'), scenario)
  await appendSyntheticEvent(runDir, {
    kind: 'scenario_synthetic_start', attempt: generation, scenario_id: unitId,
    timestamp: recordedAt, intent_result_sha256: canonicalResultSha256(result),
  })
  if (_afterSyntheticStart) await _afterSyntheticStart()
  await writeJsonAtomic(attemptPath, result)
  await writeJsonAtomic(unitResultPath(containerDir), result)
  await writeJsonAtomic(unitMetaPath(containerDir), { ...meta, attempt: generation })
  await appendSyntheticEvent(runDir, {
    kind: 'scenario_synthetic_end', attempt: generation, scenario_id: unitId,
    status: result.status, timestamp: recordedAt,
    canonical_result_sha256: canonicalResultSha256(result),
  })
  return { result, meta: { ...meta, attempt: generation } }
}

export function commitSyntheticScenario(input) {
  return withCommitLock(input.runDir, () => commitSyntheticScenarioLocked(input))
}
