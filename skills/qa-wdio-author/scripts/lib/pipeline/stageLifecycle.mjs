import { nowIso } from '../../../../../lib/json-io.mjs'
import { buildStageRecord, buildStepRecord } from '../../../../../lib/run-trace/events.mjs'
import { appendTrace } from '../../../../../lib/run-trace/writer.mjs'
import { closeStageCost, failStageCost, openStageCost, readCostEvents } from './costChannel.mjs'
import { findOpenAttempt } from '../../../../../lib/cost-tracker/lifecycle.mjs'
import { withStageStatus } from './runState.mjs'
import { closeOpenLlmCalls } from '../trace/llmSweep.mjs'
import { recordStageOpenEvidence, recordStageOutputIo } from '../trace/stageEvidence.mjs'

export const SPAWN_PAUSE_STEP = 'spawn_pause'
const PAUSE_REASON = 'stage paused for a subagent; the resumed process closes it. SPAWN_MANIFEST:'

const attemptOf = async (runDir, stage, fallback) => {
  const open = findOpenAttempt(await readCostEvents(runDir), stage)
  return open || fallback
}

export async function ensureStageOpen({ runDir, runId, stage, task }) {
  const open = findOpenAttempt(await readCostEvents(runDir), stage)
  if (open) return { task, attempt: open }
  return beginStage({ runDir, runId, stage, task })
}

export async function beginStage({ runDir, runId, stage, task }) {
  const timestamp = nowIso()
  const existing = findOpenAttempt(await readCostEvents(runDir), stage)
  if (existing) {
    return { task: withStageStatus(task, stage, 'in_progress', timestamp), attempt: existing }
  }
  const attempt = await openStageCost(runDir, stage, timestamp)
  await appendTrace(runDir, buildStageRecord({
    runId, stage, attempt, timestamp, lifecycle: 'open',
  }))
  await recordStageOpenEvidence({ runDir, runId, stage, attempt, task })
  return { task: withStageStatus(task, stage, 'in_progress', timestamp), attempt }
}

export async function finishStage({ runDir, runId, stage, task, attempt }) {
  const timestamp = nowIso()
  const closed = await closeStageCost(runDir, stage, timestamp)
  const resolvedAttempt = closed || attempt
  await appendTrace(runDir, buildStageRecord({
    runId, stage, attempt: resolvedAttempt, timestamp, lifecycle: 'close',
  }))
  await recordStageOutputIo({ runDir, runId, stage, attempt: resolvedAttempt, task })
  await closeOpenLlmCalls(runDir, { runId, stage, attempt: resolvedAttempt })
  return { task: withStageStatus(task, stage, 'completed', timestamp), attempt: resolvedAttempt }
}

export async function failStage({ runDir, runId, stage, task, attempt, error }) {
  const timestamp = nowIso()
  const failed = await failStageCost(runDir, stage, timestamp, error)
  const resolvedAttempt = failed || attempt
  await appendTrace(runDir, buildStageRecord({
    runId, stage, attempt: resolvedAttempt, timestamp, lifecycle: 'fail', error,
  }))
  await recordStageOutputIo({ runDir, runId, stage, attempt: resolvedAttempt, task })
  await closeOpenLlmCalls(runDir, {
    runId, stage, attempt: resolvedAttempt, stageFailed: true,
  })
  return {
    task: withStageStatus(task, stage, 'failed', timestamp, { error }),
    attempt: resolvedAttempt,
  }
}

export async function completeStageIfNeeded({ runDir, runId, stage, task }) {
  if (task.stages?.[stage]?.status === 'completed') return { task }
  const opened = await ensureStageOpen({ runDir, runId, stage, task })
  return finishStage({
    runDir, runId, stage, task: opened.task, attempt: opened.attempt,
  })
}

export async function haltStage({ runDir, runId, stage, task, reason, attempt }) {
  const timestamp = nowIso()
  const resolvedAttempt = await attemptOf(runDir, stage, attempt)
  await appendTrace(runDir, buildStepRecord({
    runId,
    stage,
    attempt: resolvedAttempt,
    timestamp,
    name: 'phase_halt',
    status: 'halted',
    reason,
  }))
  await recordStageOutputIo({ runDir, runId, stage, attempt: resolvedAttempt, task })
  return {
    task: withStageStatus(task, stage, 'halted', timestamp, { reason }),
    attempt: resolvedAttempt,
  }
}

export async function pauseStage({ runDir, runId, stage, task, attempt, manifestPath }) {
  const timestamp = nowIso()
  const resolvedAttempt = await attemptOf(runDir, stage, attempt)
  await appendTrace(runDir, buildStepRecord({
    runId,
    stage,
    attempt: resolvedAttempt,
    timestamp,
    name: SPAWN_PAUSE_STEP,
    status: 'ok',
    reason: `${PAUSE_REASON} ${manifestPath}`,
  }))
  return { task: withStageStatus(task, stage, 'in_progress', timestamp), attempt: resolvedAttempt }
}
