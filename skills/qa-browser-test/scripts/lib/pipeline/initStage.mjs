// skills/qa-browser-test/scripts/lib/pipeline/initStage.mjs
// Slice 4 (Task 9) of the runStage.mjs decomposition (see
// docs/2026-07-27-qa-browser-test-runstage-decomposition/). Relocated verbatim
// from runStage.mjs: the init stage driver, runInit.
import { readFile, cp, mkdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { join, dirname, resolve } from 'node:path'
import { beginStageWithEvent, finishStageWithEvent } from '../run-context/workflowState.mjs'
import { writeJson, nowIso } from '../../../../../lib/json-io.mjs'
import { debugInit, debugAppend, formatDebugEntry } from '../run-context/debugLog.mjs'
import { seedRunUsageFile } from '../../../../../lib/strategy-test/usageCapture.mjs'
import { resolveRepoRoot } from '../run-context/repoRoot.mjs'
import { normalizeSeed } from '../object-provisioning/seedNormalizer.mjs'
import { bindStrategyTestRun } from '../../../../../lib/strategy-test/runBinding.mjs'

export async function runInit(state, opts) {
  const { task, run } = state

  // Seed lock guard: must run even when init is already completed (resume scenario).
  // If --objects-to-create is supplied and the seed was locked on a previous run with
  // different content, reject immediately — before any other work.
  if (opts.objectsToCreate) {
    const seedTargetPath = join(opts.runDir, 'objects_to_create.seed.json')
    const seedNormalizedPathGuard = join(opts.runDir, 'objects_to_create.seed.normalized.json')
    if (existsSync(seedTargetPath)) {
      const incoming = await readFile(opts.objectsToCreate, 'utf8')
      const existing = await readFile(seedTargetPath, 'utf8')
      if (incoming !== existing) {
        throw new Error(
          `Stage 1: seed already locked for this run (${seedTargetPath}). ` +
          `Re-passing --objects-to-create with a different file is not supported. Start a fresh run instead.`
        )
      }
      // Re-normalize if the deterministic sidecar is missing or corrupt (Stage 2 reads it;
      // a lost sidecar would strand the run even on resume after init is completed).
      let sidecarOk = false
      if (existsSync(seedNormalizedPathGuard)) {
        try { JSON.parse(await readFile(seedNormalizedPathGuard, 'utf8')); sidecarOk = true } catch { sidecarOk = false }
      }
      if (!sidecarOk) {
        const lockedRaw = JSON.parse(existing)
        const runIdForNorm = task.run_id || 'UNKNOWN'
        await writeJson(seedNormalizedPathGuard, normalizeSeed(lockedRaw, runIdForNorm))
      }
    }
  }

  if (task.stages.init.status === 'completed') return state

  const { task: updatedTask, run: updatedRun } = await beginStageWithEvent(task, run, 'init', { runDir: opts.runDir })

  await debugInit(opts.runDir, task.run_id || 'unknown')

  const contextDir = join(opts.runDir, 'context')
  await mkdir(contextDir, { recursive: true })
  if (opts.qaPlan) {
    await cp(opts.qaPlan, join(contextDir, 'qa_plan_input.md'))
    // Task 7 (coverage-contract v3): the planner writes qa_execution_contract.json
    // ATOMICALLY next to qa_plan_final.md — when it exists beside the supplied
    // plan, carry it into the run's context so the rollout gate
    // (resolveExecutionContractForRun) can consume it. Absence is the normal
    // old-plan case: legacy v1/v2 executes untouched.
    const sidecarSource = join(dirname(opts.qaPlan), 'qa_execution_contract.json')
    if (existsSync(sidecarSource)) {
      await cp(sidecarSource, join(contextDir, 'qa_execution_contract.json'))
    }
  }

  // --- Seed ingestion (Stage 1) ---
  // When --objects-to-create is supplied, validate + copy + normalize the seed file.
  // The normalized result is written as a deterministic sidecar for Stage 2 to read.
  const seedTargetPath = join(opts.runDir, 'objects_to_create.seed.json')
  const seedNormalizedPath = join(opts.runDir, 'objects_to_create.seed.normalized.json')

  let taskWithSeedInputs = updatedTask
  if (opts.objectsToCreate) {
    if (existsSync(seedTargetPath)) {
      // Same seed on resume — sidecar recovery already handled in the lock guard above.
    } else {
      let raw
      try {
        raw = JSON.parse(await readFile(opts.objectsToCreate, 'utf8'))
      } catch (err) {
        throw new Error(`Stage 1: seed file failed to parse as JSON (${opts.objectsToCreate}): ${err.message}`)
      }
      if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
        throw new Error(
          `Stage 1: --objects-to-create must be a JSON object, got: ${
            raw === null ? 'null' : Array.isArray(raw) ? 'array' : typeof raw
          }`
        )
      }
      const RECOGNIZED = ['dashboards', 'personal_views', 'documents', 'users', 'standalone_files', 'strategy_objects', 'objects']
      const isMatrix = raw.schema_version === 'sub-object-v1' && Array.isArray(raw.objects)
      const hasAny = isMatrix || RECOGNIZED.some(k => Array.isArray(raw[k]) && raw[k].length > 0)
      if (!hasAny) {
        throw new Error(
          `Stage 1: --objects-to-create has no recognized top-level array (expected one of: ${RECOGNIZED.join(', ')}, ` +
          `or schema_version "sub-object-v1" with an objects[] array). ` +
          `Found keys: ${Object.keys(raw).join(', ') || '(none)'}`
        )
      }
      // F9: for sub-object-v1 manifests, validate structure early in Stage 1 so the error is
      // surfaced with a clear "Stage 1 validation" message rather than a raw internal throw
      // from parseMatrix deep inside objectMatrixDispatch.mjs.
      if (isMatrix) {
        const { parseMatrix: validateMatrixSeed } = await import('../test-plan/subObjectV1.mjs')
        try {
          validateMatrixSeed(raw)
        } catch (err) {
          throw new Error(`Stage 1: sub-object-v1 seed validation failed: ${err.message}`)
        }
      }
      // Normalize first — if normalization throws, we haven't written the lock
      // file yet, so a retry will re-validate and re-normalize cleanly.
      const normalized = normalizeSeed(raw, updatedTask.run_id || 'UNKNOWN')
      await cp(opts.objectsToCreate, seedTargetPath)
      await writeJson(seedNormalizedPath, normalized)
      await debugAppend(opts.runDir, formatDebugEntry(nowIso(), 'init:seed', {
        seed_source: opts.objectsToCreate,
        schema: normalized.schema_version || 'legacy',
        strategy_objects_count: (normalized.strategy_objects || []).length,
        standalone_files_count: (normalized.standalone_files || []).length,
        objects_count: (normalized.objects || []).length,
        chapters_count: (normalized.chapters || []).length,
        typed_index: normalized.typed_index,
        warnings: normalized.warnings || [],
      }))
      taskWithSeedInputs = {
        ...updatedTask,
        inputs: { ...(updatedTask.inputs || {}), objects_to_create_seed: 'objects_to_create.seed.json' },
      }
    }
  }
  // --- end seed ingestion ---

  const envData = {
    envs: taskWithSeedInputs.envs || {},
    project: taskWithSeedInputs.run_id,
    headless: taskWithSeedInputs.flags?.headless ?? true,
  }
  await writeJson(join(contextDir, 'environment.json'), envData)
  await debugAppend(opts.runDir, formatDebugEntry(nowIso(), 'init:env', envData))

  await mkdir(join(opts.runDir, 'screenshots'), { recursive: true })
  await mkdir(join(opts.runDir, 'test-data'), { recursive: true })
  await seedRunUsageFile(opts.runDir)

  // Begin the strategy-test run that owns knowledge for this qa-browser-test run.
  // Fails hard on error — no subagent prompt is buildable without strategy_test_run_dir.
  const repoRoot = resolveRepoRoot()
  const stCli = join(repoRoot, 'bin', 'strategy-test-run')
  const args = ['begin', task.run_id, '--repo-root', repoRoot, '--json']
  if (process.env.QA_STRATEGY_TEST_RUNS_ROOT) {
    args.push('--runs-root', resolve(process.env.QA_STRATEGY_TEST_RUNS_ROOT))
  }
  const result = spawnSync(process.execPath, [stCli, ...args], { encoding: 'utf8', timeout: 30 * 60 * 1000 })
  if (result.signal === 'SIGTERM') {
    throw new Error(
      `strategy-test-run begin timed out after 30 minutes. The strategy-test-run process is still running.\n` +
      `  Check status manually: ${stCli} ${args.join(' ')}`
    )
  }
  if (result.status !== 0) {
    const errOut = [result.error?.message, result.stderr, result.stdout].filter(Boolean).join('\n')
    throw new Error(`strategy-test-run begin failed: ${errOut}\n  retry: ${stCli} ${args.join(' ')}`)
  }
  let payload
  try { payload = JSON.parse(result.stdout) } catch {
    throw new Error(`strategy-test-run begin returned non-JSON output: ${result.stdout}`)
  }
  if (!payload?.ok || typeof payload.run_dir !== 'string') {
    throw new Error(`strategy-test-run begin payload missing ok/run_dir: ${result.stdout}`)
  }

  // Phase 1c: store the ABSOLUTE run dir plus the checkout it was created in. Storing it
  // repo-root-relative is what stranded BCIN-8194 — resolveRepoRoot() returns the WORKTREE
  // root inside a worktree, so when that worktree was deleted every later stage resolved
  // the same relative path against the main repo, where it had never existed.
  const runWithPath = bindStrategyTestRun(updatedRun, { runDir: payload.run_dir, repoRoot })

  const { task: completedTask, run: completedRun } = await finishStageWithEvent(taskWithSeedInputs, runWithPath, 'init', { runDir: opts.runDir })
  return { ...state, task: completedTask, run: completedRun }
}
