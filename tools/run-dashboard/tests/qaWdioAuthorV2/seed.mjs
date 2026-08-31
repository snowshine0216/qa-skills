import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { buildRunDetail } from '../../../../lib/run-trace/dashboard/viewModel.mjs'
import { buildRunReport } from '../../../../lib/run-trace/report.mjs'
import { collectRunInputs } from '../../../../lib/run-trace/reportIo.mjs'
import { scanRunDir } from '../../runDirScan.mjs'
import { skillProfile } from '../../skillRegistry.mjs'

export const FEATURE = 'FEAT-V2'
export const GENERATED_AT = '2026-08-26T16:00:00.000Z'
export const V2_STAGES = Object.freeze([
  'init', 'inputs', 'analyze', 'plan', 'bind', 'author',
  'local_run', 'pr', 'ci_job', 'ci_run', 'finalize',
])

export const T = Object.freeze([
  '2026-08-26T10:00:00.000Z',
  '2026-08-26T10:00:04.000Z',
  '2026-08-26T10:00:08.000Z',
  '2026-08-26T10:00:12.000Z',
  '2026-08-26T10:00:16.000Z',
  '2026-08-26T10:00:20.000Z',
  '2026-08-26T10:00:24.000Z',
  '2026-08-26T10:00:28.000Z',
  '2026-08-26T10:00:32.000Z',
  '2026-08-26T10:00:36.000Z',
  '2026-08-26T10:00:40.000Z',
  '2026-08-26T10:00:44.000Z',
])

export function costOpen(stage, timestamp) {
  return { kind: 'start', stage, attempt: 1, timestamp, lifecycle: 'open' }
}

export function costClose(stage, timestamp) {
  return { kind: 'end', stage, attempt: 1, timestamp, lifecycle: 'close' }
}

export function costFail(stage, timestamp, error) {
  return { kind: 'end', stage, attempt: 1, timestamp, lifecycle: 'fail', status: 'error', error }
}

export function runDocument({ runId, finalizedAt = null }) {
  return {
    run_id: runId,
    run_key: runId,
    started_at: T[0],
    finalized_at: finalizedAt,
    workflow: { profile: 'generic-v2' },
  }
}

export function seedRun(root, { runId, runJson, cost, trace }) {
  const runDir = join(root, 'output', 'qa-wdio-author', FEATURE, 'runs', runId)
  mkdirSync(runDir, { recursive: true })
  writeFileSync(join(runDir, 'run.json'), JSON.stringify(runJson), 'utf8')
  writeFileSync(join(runDir, 'cost_events.jsonl'), `${cost.map((row) => JSON.stringify(row)).join('\n')}\n`, 'utf8')
  writeFileSync(join(runDir, 'trace.jsonl'), `${trace.map((row) => JSON.stringify(row)).join('\n')}\n`, 'utf8')
  return runDir
}

export function recompute(runDir) {
  const profile = skillProfile('qa-wdio-author')
  const inputs = collectRunInputs(runDir)
  const pipeline = profile.pipelineForRun(inputs.runJson)
  const report = buildRunReport({ ...inputs, pipeline, generatedAt: GENERATED_AT })
  return {
    report,
    detail: buildRunDetail({
      report,
      phaseNotes: profile.phaseNotes,
      scanned: scanRunDir(runDir),
    }),
  }
}

export function mergeLedger(...parts) {
  return {
    cost: parts.flatMap((part) => part.cost ?? []),
    trace: parts.flatMap((part) => part.trace ?? []),
  }
}
