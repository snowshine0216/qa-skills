// Run/task serialization adapters (Batch 4 extraction from workflowState.mjs).
//
// loadState/saveState are the sole task.json/run.json I/O boundary: loadState merges disk
// state over fresh defaults and regenerates the request-fulfillment model; saveState stamps
// updated_at and persists via the atomic writer. See
// scripts/test/workflowState.stateRoundTrip.test.mjs for the byte-compatibility pin this file
// must preserve.
import { randomUUID } from 'node:crypto'
import { mkdir } from 'node:fs/promises'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readJson, writeJsonAtomic, fileExists, nowIso } from '../../../../../lib/json-io.mjs'
import { defaultTask, defaultRun } from './workflowStateDefaults.mjs'
import { applyRequestModel } from './requestModel.mjs'
import { syncTaskDraftState } from './draftDiscovery.mjs'
import { buildEvalFixtureProvenance } from './runtimeInputNormalization.mjs'

const MODULE_DIR = dirname(fileURLToPath(import.meta.url))
const SKILL_ROOT = resolve(MODULE_DIR, '..', '..', '..')
const REPO_ROOT = resolve(SKILL_ROOT, '..', '..')

function resolveCanonicalSkillRoot() {
  const overridden = String(process.env.FQPO_CANONICAL_SKILL_ROOT || '').trim()
  if (!overridden) {
    return SKILL_ROOT
  }
  const snapshotRootName = basename(SKILL_ROOT)
  if (snapshotRootName === 'candidate_snapshot' || snapshotRootName === 'champion_snapshot') {
    return overridden
  }
  return SKILL_ROOT
}

export function getSkillRoot() {
  return resolveCanonicalSkillRoot()
}

export async function ensureRunDirs(runDir) {
  await mkdir(join(runDir, 'context'), { recursive: true })
  await mkdir(join(runDir, 'drafts'), { recursive: true })
}

export function resolveLegacyRunDir(featureId) {
  return resolve(resolveCanonicalSkillRoot(), 'runs', featureId)
}

async function maybeMigrateLegacyRun(featureId, runDir) {
  const override = String(process.env.FQPO_RUN_DIR || '').trim()
  if (override) {
    return { migrated: false, legacyRunDir: '' }
  }

  const canonicalExists = await fileExists(runDir)
  const legacyRunDir = resolveLegacyRunDir(featureId)
  const legacyExists = await fileExists(legacyRunDir)

  if (canonicalExists && legacyExists) {
    throw new Error(
      `MIGRATION_CONFLICT: Both canonical run (${runDir}) and legacy run (${legacyRunDir}) exist. ` +
      `Resolve manually by removing one or set FQPO_RUN_DIR to choose explicitly.`
    )
  }

  if (!canonicalExists && legacyExists) {
    throw new Error(
      `MIGRATION_REQUIRED: Legacy run exists at ${legacyRunDir} but canonical location ${runDir} is empty. ` +
      `Run migration script first before proceeding.`
    )
  }

  return { migrated: false, legacyRunDir: '' }
}

export async function loadState(featureId, runDir, options = {}) {
  const migration = await maybeMigrateLegacyRun(featureId, runDir)
  await ensureRunDirs(runDir)
  const taskPath = join(runDir, 'task.json')
  const runPath = join(runDir, 'run.json')
  const envRunKey = String(options.runKey || process.env.FQPO_RUN_KEY || '').trim()
  const existingTask = await readJson(taskPath, null)
  const persistedTask = existingTask ? { ...existingTask } : null
  const runKey = envRunKey || existingTask?.run_key || randomUUID()
  const task = existingTask ? { ...defaultTask(featureId, runKey), ...existingTask } : defaultTask(featureId, runKey)
  const run = (await readJson(runPath, null))
    ? { ...defaultRun(runKey), ...(await readJson(runPath, {})) }
    : defaultRun(runKey)

  task.feature_id = featureId
  task.run_key = task.run_key || runKey
  run.run_key = run.run_key || task.run_key
  task.updated_at = task.updated_at || nowIso()
  run.updated_at = run.updated_at || nowIso()
  applyRequestModel(task, featureId)
  if (migration.migrated) {
    task.legacy_project_dir = migration.legacyRunDir
    task.migrated_from_legacy_at = task.migrated_from_legacy_at || migration.migratedAt
    run.legacy_migration = run.legacy_migration || {
      source: migration.legacyRunDir,
      migrated_at: migration.migratedAt,
    }
  }

  await syncTaskDraftState(task, runDir)

  return { taskPath, runPath, task, run, persistedTask }
}

// P0-2 (adversarial review): task.json/run.json MUST be written via the atomic
// (temp-file + fsync + rename) path, not the bare writeJson. A crash mid-write of a
// plain writeFile truncates task.json in place; every subsequent loadState throws on
// the truncated JSON (readJson only swallows ENOENT, not a parse error), permanently
// bricking the run. writeJsonAtomic (lib/json-io.mjs, the same helper runPhase2_5.mjs
// already uses for coverage_spine.json) never exposes a partially-written target — the
// old content stays at taskPath/runPath until the new content is fully durable and
// rename(2) swaps it in atomically. Mutation semantics (task.updated_at set in place)
// are intentionally UNCHANGED by this fix — only the write mechanism moved.
export async function saveState({ taskPath, runPath, task, run }) {
  const timestamp = nowIso()
  task.updated_at = timestamp
  run.updated_at = timestamp
  if (!Array.isArray(run.blocking_issues)) run.blocking_issues = []
  if (!Array.isArray(run.advisories)) run.advisories = []
  if (!Array.isArray(run.bypass_audit_log)) run.bypass_audit_log = []
  run.eval_fixture_provenance = buildEvalFixtureProvenance(task, process.env, run.eval_fixture_provenance)
  await writeJsonAtomic(taskPath, task)
  await writeJsonAtomic(runPath, run)
}

export function resolveRunPaths(runDir, featureId) {
  return {
    runDir,
    contextDir: join(runDir, 'context'),
    draftsDir: join(runDir, 'drafts'),
    taskPath: join(runDir, 'task.json'),
    runPath: join(runDir, 'run.json'),
    artifactLookupPath: join(runDir, 'context', `artifact_lookup_${featureId}.md`),
  }
}

export function resolveDefaultRunDir(featureId, cwd = process.cwd()) {
  void cwd
  const override = String(process.env.FQPO_RUN_DIR || '').trim()
  if (override) {
    return resolve(override)
  }
  return resolve(REPO_ROOT, 'output', 'qa-plan-orchestrator', featureId)
}
