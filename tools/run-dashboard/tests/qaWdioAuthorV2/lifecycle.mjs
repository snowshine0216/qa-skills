import { join } from 'node:path'
import {
  buildGateRecord, buildInvocationRecord, buildIoRecord, buildStageRecord, buildStepRecord,
} from '../../../../lib/run-trace/events.mjs'
import { buildLlmCompletion, buildLlmDispatch, deriveCallId } from '../../../../lib/run-trace/llm.mjs'
import { measured } from '../../../../lib/run-trace/schema.mjs'
import { costFail, costOpen, mergeLedger, runDocument, T, V2_STAGES } from './seed.mjs'

const HALT_REASON = 'plan-unconfirmed: operator has not approved the contract'
const FAIL_REASON = 'missing green prefix: expected ReportEditor_sqlView'

function stageOpen(runId, stage, timestamp) {
  return buildStageRecord({ runId, stage, attempt: 1, timestamp, lifecycle: 'open' })
}

function stageClose(runId, stage, timestamp) {
  return buildStageRecord({ runId, stage, attempt: 1, timestamp, lifecycle: 'close' })
}

function stageFail(runId, stage, timestamp, error) {
  return buildStageRecord({ runId, stage, attempt: 1, timestamp, lifecycle: 'fail', error })
}

export function closedThrough(runId, lastStage) {
  const end = V2_STAGES.indexOf(lastStage)
  const cost = []
  const trace = []
  for (let index = 0; index <= end; index += 1) {
    const stage = V2_STAGES[index]
    cost.push(costOpen(stage, T[index]), { kind: 'end', stage, attempt: 1, timestamp: T[index + 1], lifecycle: 'close' })
    trace.push(stageOpen(runId, stage, T[index]), stageClose(runId, stage, T[index + 1]))
  }
  return { cost, trace }
}

function opened(runId, stage) {
  const index = V2_STAGES.indexOf(stage)
  return {
    cost: [costOpen(stage, T[index])],
    trace: [stageOpen(runId, stage, T[index])],
  }
}

function llmDispatch({ runId, runDir, stage, agentId, fileName, timestamp, model, receiptRequired = true }) {
  const outputPath = join(runDir, fileName)
  return buildLlmDispatch({
    runId, stage, attempt: 1, timestamp,
    callId: deriveCallId({ stage, attempt: 1, agentId, outputPath }),
    agentId, agentName: agentId, outputPath, promptPath: `${outputPath}.prompt.txt`,
    model, modelSource: 'declared', receiptRequired,
  })
}

function llmComplete(dispatch, { timestamp, tokens, tokenSource, model }) {
  return buildLlmCompletion({
    runId: dispatch.run_id, stage: dispatch.stage, attempt: 1, timestamp,
    callId: dispatch.call_id, agentId: dispatch.agent_id, agentName: dispatch.agent_name,
    outputPath: dispatch.output_path, promptPath: dispatch.prompt_path,
    model, modelSource: 'declared', receiptRequired: dispatch.receipt_required,
    receiptStatus: 'validated', tokens: measured(tokens), tokenSource,
  })
}

export function haltedFixture({ runId, runDir }) {
  const plan = opened(runId, 'plan')
  const halt = buildStepRecord({
    runId, stage: 'plan', attempt: 1, timestamp: T[3], name: 'phase_halt', status: 'halted', reason: HALT_REASON,
  })
  return {
    runJson: runDocument({ runId }),
    ...mergeLedger(closedThrough(runId, 'analyze'), plan, { trace: [halt] }),
    runDir,
  }
}

export function plannerPausedFixture({ runId, runDir }) {
  const analyze = opened(runId, 'analyze')
  const dispatch = llmDispatch({
    runId, runDir, stage: 'analyze', agentId: 'analyze-wdio-r1',
    fileName: 'ledger/automation_contract.draft.json', timestamp: T[2], model: 'opus',
  })
  const pause = buildStepRecord({
    runId, stage: 'analyze', attempt: 1, timestamp: T[2], name: 'spawn_pause', status: 'ok',
    reason: 'stage paused for a subagent; the resumed process closes it. SPAWN_MANIFEST: spawn_manifest_analyze.json',
  })
  return {
    runJson: runDocument({ runId }),
    ...mergeLedger(closedThrough(runId, 'inputs'), analyze, { trace: [dispatch, pause] }),
  }
}

export function authorPausedFixture({ runId, runDir }) {
  const author = opened(runId, 'author')
  const dispatch = llmDispatch({
    runId, runDir, stage: 'author', agentId: 'author-wdio',
    fileName: 'work/spec.js', timestamp: T[5], model: 'sonnet',
  })
  const pause = buildStepRecord({
    runId, stage: 'author', attempt: 1, timestamp: T[5], name: 'spawn_pause', status: 'ok',
    reason: 'stage paused for a subagent; the resumed process closes it. SPAWN_MANIFEST: spawn_manifest_author.json',
  })
  return {
    runJson: runDocument({ runId }),
    ...mergeLedger(closedThrough(runId, 'bind'), author, { trace: [dispatch, pause] }),
  }
}

export function failedFixture({ runId }) {
  const index = V2_STAGES.indexOf('local_run')
  const failed = {
    cost: [costOpen('local_run', T[index]), costFail('local_run', T[index + 1], FAIL_REASON)],
    trace: [stageOpen(runId, 'local_run', T[index]), stageFail(runId, 'local_run', T[index + 1], FAIL_REASON)],
  }
  return {
    runJson: runDocument({ runId }),
    ...mergeLedger(closedThrough(runId, 'author'), failed),
  }
}

export function finalizedFixture({ runId, runDir }) {
  const analyze = llmDispatch({
    runId, runDir, stage: 'analyze', agentId: 'analyze-wdio-r1',
    fileName: 'ledger/automation_contract.draft.json', timestamp: T[2], model: 'opus',
  })
  const author = llmDispatch({
    runId, runDir, stage: 'author', agentId: 'author-wdio',
    fileName: 'work/spec.js', timestamp: T[5], model: 'sonnet',
  })
  const extras = [
    analyze,
    llmComplete(analyze, { timestamp: T[3], tokens: { input: 1000, output: 200 }, tokenSource: 'exact', model: 'opus' }),
    author,
    llmComplete(author, { timestamp: T[6], tokens: { input: 300, output: 50 }, tokenSource: 'estimated', model: 'sonnet' }),
    buildInvocationRecord({
      runId, stage: 'analyze', attempt: 1, timestamp: T[2], entry: 'driveAnalyze',
      params: { feature: 'FEAT-V2', env_url: 'https://library.example.test' },
      promptPaths: [analyze.prompt_path], manifestPath: join(runDir, 'spawn_manifest_analyze.json'),
    }),
    buildIoRecord({
      runId, stage: 'analyze', attempt: 1, timestamp: T[3], direction: 'out',
      path: analyze.output_path, declared: true, present: true, bytes: 24,
    }),
    buildGateRecord({
      runId, stage: 'plan', attempt: 1, timestamp: T[4], gate: 'plan_approval', verdict: 'pass', violations: [],
    }),
  ]
  return {
    runJson: runDocument({ runId, finalizedAt: T[11] }),
    ...mergeLedger(closedThrough(runId, 'finalize'), { trace: extras }),
  }
}
