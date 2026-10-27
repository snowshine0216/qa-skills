import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { nowIso, readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { stampStartProvenance } from '../../../../../lib/run-trace/stampProvenance.mjs'
import { CONTRACT_SCHEMA_VERSION_V2 } from '../contract/schema.mjs'
import { PROFILE_GENERIC_V2, stagesForProfile } from './stagePipeline.mjs'

const defaultStage = (status = 'pending') => ({
  status,
  started_at: null,
  completed_at: null,
})

function copiedUsers(parsed) {
  return (parsed.users || []).map((entry) => ({ role: entry.role, username: entry.username }))
}

export function defaultTask(feature, parsed = {}, { runId, profile } = {}) {
  const timestamp = nowIso()
  const workflowProfile = profile || PROFILE_GENERIC_V2
  return {
    run_id: runId || feature,
    feature,
    status: 'pending',
    overall_status: 'pending',
    env: parsed.env,
    env_url: parsed.envUrl,
    qa_plan: null,
    automation_user: null,
    ineligible_user: null,
    users: copiedUsers(parsed),
    role_env: { ...(parsed.passwordEnv || {}) },
    bind_map: null,
    plan_digest: null,
    plan_reuse_digest: null,
    plan_approval: null,
    plan_feedback_round: null,
    ci_job: null,
    pr_url: null,
    request_file: parsed.requestFile || null,
    stages: Object.fromEntries(
      stagesForProfile(workflowProfile).map((stage) => [stage, defaultStage()]),
    ),
    created_at: timestamp,
    updated_at: timestamp,
  }
}

export function defaultRun(feature, { runId, profile } = {}) {
  return {
    run_id: runId || feature,
    feature,
    contract_schema_version: CONTRACT_SCHEMA_VERSION_V2,
    workflow: { profile: profile || PROFILE_GENERIC_V2 },
    run_key: randomUUID(),
    started_at: nowIso(),
    finalized_at: null,
  }
}

export function stampRunStart(run, { mainRoot, argv = [] } = {}) {
  const flags = argv.filter((arg) => /^--[a-z0-9-]+$/.test(String(arg)))
  return stampStartProvenance({ ...run }, { mainRoot, flags })
}

const STAGE_STATUS_EXTRAS = new Set(['error', 'reason'])

function copiedStageExtra(extra) {
  if (!extra || typeof extra !== 'object' || Array.isArray(extra)) return {}
  return Object.fromEntries(
    Object.entries(extra).filter(([key, value]) => STAGE_STATUS_EXTRAS.has(key) && value != null),
  )
}

export function withStageStatus(task, stage, status, timestamp = nowIso(), extra = {}) {
  const current = task.stages?.[stage] || defaultStage()
  const updatedStage = {
    ...current,
    status,
    started_at: status === 'pending' ? current.started_at : (current.started_at || timestamp),
    ...(status === 'completed' || status === 'failed' ? { completed_at: timestamp } : {}),
    ...copiedStageExtra(extra),
  }
  const stages = { ...task.stages, [stage]: updatedStage }
  const blocked = Object.values(stages).some((entry) => entry.status === 'halted')
  const failed = Object.values(stages).some((entry) => entry.status === 'failed')
  const overall = blocked ? 'blocked' : (failed ? 'failed' : 'in_progress')
  return {
    ...task,
    status: overall,
    overall_status: overall,
    stages,
    updated_at: timestamp,
  }
}

export async function loadState(runDir) {
  return {
    task: await readJson(join(runDir, 'task.json'), null),
    run: await readJson(join(runDir, 'run.json'), null),
  }
}

export async function saveState(runDir, { task, run }) {
  await writeJsonAtomic(join(runDir, 'task.json'), task)
  const currentRun = task.plan_input ? { ...run, plan_input: task.plan_input,
    contract_schema_version: task.plan_input.contract_schema_version } : run
  await writeJsonAtomic(join(runDir, 'run.json'), currentRun)
}
