import { readFileSync } from 'node:fs'
import { nowIso } from '../../../../../lib/json-io.mjs'
import {
  buildGateRecord,
  buildInvocationRecord,
  buildIoRecord,
} from '../../../../../lib/run-trace/events.mjs'
import { appendTrace } from '../../../../../lib/run-trace/writer.mjs'
import { bindRequirementsPath } from '../contract/paths.mjs'
import { declaredStageIo, finalizeReportIo } from './declaredIo.mjs'
import { inspectTracePath } from './inspectPath.mjs'
import { stageInvocationParams } from './invocationParams.mjs'

export const V2_GATES = Object.freeze([
  'contract_validation',
  'plan_approval',
  'author_completion',
  'local_green',
  'pr_identity',
  'ci_must_match',
  'ci_green',
  'finalize_completeness',
])

function describeError(error) {
  if (error instanceof Error) return `${error.name}: ${error.message}`
  return `non-Error thrown: ${String(error)}`
}

function warn(runDir, detail) {
  console.log(`WARN [run-trace] ${runDir}: ${detail}`)
}

function asViolations(value) {
  if (Array.isArray(value)) return value.map((item) => String(item))
  if (value == null || value === '') return []
  return [String(value)]
}

function bindRequiredOf(runDir) {
  try {
    const json = JSON.parse(readFileSync(bindRequirementsPath(runDir), 'utf8'))
    return Array.isArray(json?.requirements) && json.requirements.length > 0
  } catch {
    return false
  }
}

async function appendIoRows({ runDir, runId, stage, attempt, timestamp, direction, rows }) {
  for (const entry of rows) {
    if (entry.direction !== direction) continue
    const { present, bytes, sha256 } = inspectTracePath(entry.path)
    await appendTrace(runDir, buildIoRecord({
      runId,
      stage,
      attempt,
      timestamp,
      direction,
      path: entry.path,
      declared: entry.declared !== false,
      present,
      bytes,
      sha256,
    }))
  }
}

async function appendInvocation({ runDir, runId, stage, attempt, task }) {
  let resolved
  try {
    resolved = stageInvocationParams({ stage, task })
  } catch (error) {
    resolved = {
      entry: `qa-wdio-author ${stage}`,
      params: {
        unresolved: `the parameter builder threw, so this stage's arguments were not recorded: ${describeError(error)}`,
      },
    }
  }
  await appendTrace(runDir, buildInvocationRecord({
    runId,
    stage,
    attempt,
    timestamp: nowIso(),
    entry: resolved.entry,
    params: resolved.params,
  }))
}

/** Record invocation + declared inputs. Never throws. */
export async function recordStageOpenEvidence({ runDir, runId, stage, attempt, task } = {}) {
  if (!runDir || !stage) return
  try {
    await appendInvocation({ runDir, runId, stage, attempt, task })
    const rows = declaredStageIo({
      stage, runDir, task, bindRequired: bindRequiredOf(runDir),
    })
    await appendIoRows({
      runDir, runId, stage, attempt, timestamp: nowIso(), direction: 'in', rows,
    })
  } catch (error) {
    warn(runDir, `open evidence for ${stage} not written (${describeError(error)})`)
  }
}

/** Record declared outputs. Never throws. */
export async function recordStageOutputIo({ runDir, runId, stage, attempt, task } = {}) {
  if (!runDir || !stage) return
  try {
    const rows = declaredStageIo({
      stage, runDir, task, bindRequired: bindRequiredOf(runDir),
    })
    await appendIoRows({
      runDir, runId, stage, attempt, timestamp: nowIso(), direction: 'out', rows,
    })
  } catch (error) {
    warn(runDir, `output io for ${stage} not written (${describeError(error)})`)
  }
}

/** Append one gate row. Never throws. */
export async function recordGate({
  runDir, runId, stage, attempt, gate, verdict, violations,
} = {}) {
  if (!runDir || !gate) return
  try {
    await appendTrace(runDir, buildGateRecord({
      runId,
      stage,
      attempt,
      timestamp: nowIso(),
      gate,
      verdict,
      violations: asViolations(violations),
    }))
  } catch (error) {
    warn(runDir, `gate ${gate} for ${stage} not written (${describeError(error)})`)
  }
}

function completenessViolations(report) {
  const rows = report?.completeness?.violations
  if (!Array.isArray(rows)) return []
  return rows.map((row) => String(row?.detail || row?.type || row))
}

/** Append finalize report I/O + completeness gate. Never throws. Does not reopen the stage. */
export async function recordFinalizeReport({ runDir, runId, attempt, report } = {}) {
  if (!runDir) return
  try {
    await appendIoRows({
      runDir,
      runId,
      stage: 'finalize',
      attempt,
      timestamp: nowIso(),
      direction: 'out',
      rows: finalizeReportIo(runDir),
    })
    await recordGate({
      runDir,
      runId,
      stage: 'finalize',
      attempt,
      gate: 'finalize_completeness',
      verdict: report?.completeness?.verdict || 'not_yet_evaluated',
      violations: completenessViolations(report),
    })
  } catch (error) {
    warn(runDir, `finalize report evidence not written (${describeError(error)})`)
  }
}
