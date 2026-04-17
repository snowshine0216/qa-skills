/**
 * perPhaseEval.mjs — Glue between run-eval.mjs and the perPhase/ evaluators.
 *
 * Responsibilities:
 *   1. Dispatch to the right evaluator module by phaseId.
 *   2. Read the latest task.json/run.json from the run dir so evaluators see
 *      the same state production phase-validators saw.
 *   3. Optionally spawn an LLM grader subagent in parallel (when ENABLE_LLM_GRADER=true).
 *   4. Persist `eval/<phase>.json` to the run dir for click-through in the dashboard.
 *
 * All side effects (file I/O, subagent spawning) live here. The phase
 * evaluator modules themselves remain pure-ish (file reads only).
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { hasEvaluator, PHASE_EVALUATORS } from '../perPhase/index.mjs'
import { spawnLlmGrader } from './llmGrader.mjs'

async function loadStateIfPresent(runDir) {
  const taskPath = join(runDir, 'task.json')
  const runPath = join(runDir, 'run.json')
  let task = {}
  let run = {}
  try { task = JSON.parse(await readFile(taskPath, 'utf8')) } catch { /* missing is fine — evaluator will defend */ }
  try { run = JSON.parse(await readFile(runPath, 'utf8')) } catch { /* same */ }
  return { task, run }
}

/**
 * Best-effort side-car for token/model metadata. The spawn bridges do not
 * surface token counts to the harness today (see lib/spawn-bridge.mjs), so
 * this file is absent on current runs and `tokens` stays null. When a bridge
 * gains token support it can drop `<runDir>/eval/spawn_meta_<phase>.json`
 * with shape `{ tokens: {input, output, total}, model, finish_reason }` and
 * the dashboard lights up automatically.
 */
async function loadSpawnMetaIfPresent(runDir, phaseId) {
  const metaPath = join(runDir, 'eval', `spawn_meta_${phaseId}.json`)
  try {
    return JSON.parse(await readFile(metaPath, 'utf8'))
  } catch {
    return null
  }
}

async function persistEvaluation(runDir, phaseId, evaluation) {
  const evalDir = join(runDir, 'eval')
  await mkdir(evalDir, { recursive: true })
  await writeFile(
    join(evalDir, `${phaseId}.json`),
    JSON.stringify(evaluation, null, 2) + '\n',
    'utf8',
  )
}

/**
 * Evaluate a single phase. Always returns a result object (never throws on
 * an evaluator bug — instead surfaces it as a validator failure named
 * `evaluator_error`). The harness should not fail when per-phase evaluation
 * fails; per-phase signal is observability-first, gate-second.
 *
 * @param {object} args
 * @param {string} args.phaseId
 * @param {string} args.featureId
 * @param {string} args.runDir
 * @param {number} [args.durationMs]
 * @param {object} [args.taskOverride] — for tests that don't have a real task.json
 * @returns {Promise<object>} per-phase evaluation result
 */
export async function evaluatePhase({ phaseId, featureId, runDir, durationMs = null, taskOverride = null }) {
  if (!hasEvaluator(phaseId)) {
    return { phase: phaseId, skipped: true, reason: 'no evaluator registered' }
  }

  const { task: loadedTask, run } = await loadStateIfPresent(runDir)
  const task = taskOverride || loadedTask
  const ctx = { runDir, featureId, task, run }

  let result
  try {
    result = await PHASE_EVALUATORS[phaseId].evaluate(ctx)
  } catch (err) {
    result = {
      phase: phaseId,
      missing: false,
      quantitative: {},
      validators: [{ name: 'evaluator_error', ok: false, failures: [`Evaluator threw: ${err.message}`] }],
      artifact_paths: [],
      notes: [err.stack || ''],
    }
  }

  result.duration_ms = durationMs
  result.evaluated_at = new Date().toISOString()

  const spawnMeta = await loadSpawnMetaIfPresent(runDir, phaseId)
  result.tokens = spawnMeta?.tokens ?? null
  if (spawnMeta) result.spawn_meta = spawnMeta

  // LLM grader runs in parallel — caller awaits the promise at end of run.
  // We attach a Promise<llm_grade> property; persistence happens after both
  // structural eval and grader complete.
  if (process.env.ENABLE_LLM_GRADER === 'true') {
    result.llm_grader_promise = spawnLlmGrader({ phaseId, featureId, runDir, ctx })
      .catch((err) => ({ error: err.message, scores: {}, rationale: '' }))
  }

  try {
    await persistEvaluation(runDir, phaseId, sanitizeForPersist(result))
  } catch (err) {
    // Persistence errors (disk full, permissions) must not abort per-phase eval —
    // signal is observability-first. Append a validator row so the dashboard
    // shows the failure rather than silently dropping it.
    result.validators = (result.validators || []).concat([
      { name: 'persist_error', ok: false, failures: [`Failed to persist eval result: ${err.message}`] },
    ])
  }
  return result
}

function sanitizeForPersist(result) {
  // Strip the in-flight Promise before serialising — it is reattached when
  // the caller resolves it and re-persists the merged record.
  const { llm_grader_promise: _ignored, ...rest } = result
  return rest
}

/**
 * Resolve any pending llm_grader_promises in the result map and re-persist
 * the merged records. Called at the end of runCase().
 */
export async function finalizeLlmGrades({ phaseResults, runDir }) {
  await Promise.all(
    Object.entries(phaseResults).map(async ([phaseId, result]) => {
      if (!result?.llm_grader_promise) return
      const grade = await result.llm_grader_promise
      result.llm_grade = grade
      delete result.llm_grader_promise
      await persistEvaluation(runDir, phaseId, sanitizeForPersist(result))
    })
  )
}
