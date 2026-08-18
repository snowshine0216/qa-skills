import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { runDirFor } from '../../../../../lib/run-trace/layout.mjs'
import { FEATURE, SKILL, runIdFor } from './runContext.mjs'

const EXPECTED_SOURCE = '494820dc299a3c01c3e8eb83c2763b0c89fc02c98fb65b392d1132f45ebe00d0'
const EXPECTED_TEMPLATE = '7900a598e3ad481ff778be8ead61808513fa5a460f6db3741b28cf2ab1f8e3a2'

async function readJson(path) {
  try { return JSON.parse(await readFile(path, 'utf8')) } catch { return null }
}

async function traceRows(runDir) {
  try {
    return (await readFile(join(runDir, 'trace.jsonl'), 'utf8')).split('\n').filter(Boolean).map(JSON.parse)
  } catch {
    return []
  }
}

export async function verifyRun(runDir, { expectedSourceSha = EXPECTED_SOURCE, expectedTemplateSha = EXPECTED_TEMPLATE } = {}) {
  const [run, task, snapshot, report, trace] = await Promise.all([
    readJson(join(runDir, 'run.json')),
    readJson(join(runDir, 'task.json')),
    readJson(join(runDir, 'source_snapshot.json')),
    readJson(join(runDir, 'run_report.json')),
    traceRows(runDir),
  ])
  const violations = []
  const experiment = run?.experiment
  if (!experiment) violations.push('missing experiment metadata')
  if (experiment && experiment.source_snapshot_sha256 !== expectedSourceSha) violations.push('source snapshot digest mismatch')
  if (snapshot && snapshot.sha256 !== expectedSourceSha) violations.push('bound source snapshot digest mismatch')
  if (experiment && experiment.template_sha256 !== expectedTemplateSha) violations.push('template digest mismatch')
  if (experiment && (!Number.isInteger(experiment.subagent_calls_used) || experiment.subagent_calls_used > 4)) violations.push('subagent call budget exceeded or unreported')
  if (task?.pending_action) violations.push(`pending action remains: ${task.pending_action.action}`)
  if (task?.dynamic_state?.validation?.blocking_gaps?.length) violations.push(...task.dynamic_state.validation.blocking_gaps)
  if (!task?.dynamic_state?.calls?.some(({ action }) => action === 'draft')) violations.push('draft action did not complete')
  const completions = trace.filter((row) => row.kind === 'llm' && row.lifecycle === 'completed')
  if (experiment && completions.length !== experiment.subagent_calls_used) violations.push('completed LLM count does not match calls used')
  for (const row of completions) {
    if (!row.tokens?.measurable || !['exact', 'estimated'].includes(row.token_source)) violations.push(`unmeasurable token usage: ${row.call_id}`)
  }
  if (!report?.run?.provenance?.experiment && !report?.experiment) violations.push('run report lacks experiment metadata')
  return { ok: violations.length === 0, run_dir: runDir, calls_used: experiment?.subagent_calls_used ?? null, violations }
}

export async function verifyExperiment({ mainRoot, trialId, expectedSourceSha, expectedTemplateSha, featureId = FEATURE }) {
  const runDir = runDirFor(mainRoot, SKILL, featureId, runIdFor(trialId))
  return verifyRun(runDir, { expectedSourceSha, expectedTemplateSha })
}
