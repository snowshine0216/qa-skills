#!/usr/bin/env node
/**
 * run-eval.mjs — Eval harness for qa-plan-orchestrator
 *
 * Usage:
 *   npm run eval                       # all cases, live LLM
 *   npm run eval -- --case BCIN-7289   # single case
 *   npm run eval -- --dry-run          # validate fixtures only (no LLM)
 *   npm run eval -- --allow-stale      # skip generator_code_hash check
 */
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, statSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { cmdStartEnd, cmdAggregate } from '../../scripts/lib/cost/costTrackerHook.mjs'
import { checkGeneratorCodeHash, validateManifest } from '../../scripts/lib/eval/evalFixtures.mjs'
import {
  validateE2EMinimum,
  validateExecutableSteps,
  validateFinalLayering,
  validateXMindMarkHierarchy,
} from '../../scripts/lib/reviewContracts/qaPlanValidators.mjs'
import { renderFailureReport } from './lib/failureReport.mjs'
import { dispatchOf } from '../../../../lib/dispatchEnvelope.mjs'
import { deleteFeedbackFile, writeFeedbackFile } from './lib/feedbackFile.mjs'
import { scoreGoldenOracle } from './lib/goldenOracle.mjs'
import { evaluatePhase, finalizeLlmGrades } from './lib/perPhaseEval.mjs'
import { RETRY_PHASES, __resetMaxRoundsCache, getMaxRounds, getEffectiveMaxRounds } from './lib/retryConfig.mjs'
import { runPhaseWithRetries } from './lib/roundLoop.mjs'
import { hasEvaluator } from './perPhase/index.mjs'
import { isMainModule } from '../../../../lib/isMainModule.mjs'

const SKILL_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const PHASE_CLI = 'scripts/lib/runPhase.mjs'
const CASES_FILE = join(SKILL_ROOT, 'benchmarks', 'qa-plan-v2', 'cases.json')
const FIXTURE_BASE = join(SKILL_ROOT, 'benchmarks', 'qa-plan-v2', 'fixtures')
const PHASE_TIMEOUT = 5 * 60 * 1000       // max time for a single phase subprocess call
const AGENT_WAIT_TIMEOUT = 30 * 60 * 1000 // max time to wait for a spawned agent to write output

const FULL_PHASES = ['phase0', 'phase1', 'phase2', 'phase3', 'phase4a', 'phase4b', 'phase5a', 'phase5b', 'phase6', 'phase7']
const DRY_RUN_PHASES = ['phase0', 'phase1', 'phase2']

// RETRY_PHASES, getMaxRounds, and __resetMaxRoundsCache are re-exported from
// ./lib/retryConfig.mjs so existing callers (and tests that import them from
// this module) continue to work after the shared-module extraction.
export { RETRY_PHASES, __resetMaxRoundsCache, getMaxRounds }

// Dispatch is always orchestrator-driven now (CLAUDE.md "Spawn Bridge"); this
// predicate survives only because callers still branch on it.
export function isOrchestratorMode() {
  return true
}

export function getPhaseMaxRoundsForEval(phaseId) {
  return getEffectiveMaxRounds(phaseId)
}

export function shouldActivateInteractiveMode() {
  if (process.env.INTERACTIVE_DEBUG === 'true') return true
  return Boolean(process.stdout.isTTY && process.stdin.isTTY)
}

export function resolveCasesFile(args = [], defaultCasesFile = CASES_FILE) {
  const index = args.indexOf('--cases')
  if (index === -1) return defaultCasesFile
  return args[index + 1] || defaultCasesFile
}

// Exported for tests — production callers use it through the retry loop in
// handleRoundFailure. The round value in task.json advances by 1 each round.
export { bumpTaskPhaseRound, writeFailureReportFile }

// Ensures runDir/eval exists before writing the failure report. The retry
// phase writes runValidations results into runDir/eval, which normally
// creates the directory. But if the phase subprocess crashes before
// runValidations fires (e.g. missing fixture, spawn error), eval/ may be
// absent and a raw writeFile would throw ENOENT — masking the original
// failure. Creating the dir first keeps the failure report visible.
async function writeFailureReportFile({ runDir, phaseId, report }) {
  const evalDir = join(runDir, 'eval')
  await mkdir(evalDir, { recursive: true })
  const reportPath = join(evalDir, `failure_report_${phaseId}.md`)
  await writeFile(reportPath, report, 'utf8')
  return reportPath
}

// I/O: load the per-round post-validation record written by runPhase.runValidations.
// ENOENT is expected between rounds; surface all other failures to stderr so
// malformed or unreadable records are not silently hidden from the retry loop.
async function loadPostValidationRecord(runDir, phaseId) {
  const path = join(runDir, 'eval', `${phaseId}_post_validation.json`)
  try {
    return JSON.parse(await readFile(path, 'utf8'))
  } catch (err) {
    if (err.code !== 'ENOENT') {
      process.stderr.write(`[eval] failed to read ${path}: ${err.message}\n`)
    }
    return null
  }
}

// I/O: load, mutate, and save task.json to advance <phaseId>_round between rounds.
// A hand-edited or corrupted task.json can carry a non-numeric round value;
// treat any non-finite parse as 0 so we never write NaN back (which would
// cascade into `qa_plan_<phase>_rNaN.md` paths and feedback-injection checks).
async function bumpTaskPhaseRound(runDir, phaseId) {
  const taskPath = join(runDir, 'task.json')
  const task = JSON.parse(await readFile(taskPath, 'utf8'))
  const key = `${phaseId}_round`
  const parsedRound = Number(task[key])
  const currentRound = Number.isFinite(parsedRound) ? parsedRound : 0
  task[key] = currentRound + 1
  await writeFile(taskPath, JSON.stringify(task, null, 2) + '\n', 'utf8')
}

// FINAL_VALIDATORS mirrors the production phase6 call chain in runPhase.mjs:665.
// Each fn receives (content, task, ctx) where ctx carries the pre-loaded
// coverage ledger so `final_layering` runs with the same options production uses.
const FINAL_VALIDATORS = [
  { name: 'xmind_hierarchy', fn: (content) => validateXMindMarkHierarchy(content) },
  { name: 'executable_steps', fn: (content) => validateExecutableSteps(content) },
  { name: 'final_layering', fn: (content, _task, ctx) => validateFinalLayering(content, {
    // spec §3 (Task 2.4): minScenariosPerCanonical dropped to 1 — the
    // priority budget, not a fixed per-layer floor, bounds volume now.
    minScenariosPerCanonical: 1,
    coverageLedger: ctx?.coverageLedger || null,
  }) },
  { name: 'e2e_minimum', fn: (content, task) => {
    const fc = String(task.feature_classification || '').toLowerCase() === 'non_user_facing'
      ? 'non_user_facing' : 'user_facing'
    return validateE2EMinimum(content, { featureClassification: fc })
  }},
]

// I/O: load `context/coverage_ledger_<featureId>.json` if present; return null otherwise.
// Mirrors runPhase.mjs loadCoverageLedgerDocument so eval results match production.
async function loadCoverageLedgerForEval(runDir, featureId) {
  if (!featureId) return null
  const jsonPath = join(runDir, 'context', `coverage_ledger_${featureId}.json`)
  try {
    const raw = await readFile(jsonPath, 'utf8')
    return JSON.parse(raw)
  } catch {
    return null
  }
}

// I/O: load the highest-numbered phase6 draft from the drafts/ subdirectory of runDir
async function loadFinalDraft(runDir) {
  const { readdir } = await import('node:fs/promises')
  const draftsDir = join(runDir, 'drafts')
  let files
  try {
    files = await readdir(draftsDir)
  } catch {
    throw new Error(`Cannot read drafts/ in --run-dir: ${draftsDir}`)
  }
  const phase6Files = files
    .filter((f) => /^qa_plan_phase6_r\d+\.md$/.test(f))
    .sort((a, b) => {
      const na = parseInt(a.match(/r(\d+)/)[1], 10)
      const nb = parseInt(b.match(/r(\d+)/)[1], 10)
      return nb - na // descending
    })
  if (phase6Files.length === 0) {
    throw new Error(`No qa_plan_phase6_r<N>.md found in ${draftsDir}`)
  }
  return readFile(join(draftsDir, phase6Files[0]), 'utf8')
}

async function runValidatorsOnly(runDir, caseOverride) {
  // Load task.json for feature_classification
  let task = {}
  try {
    const raw = await readFile(join(runDir, 'task.json'), 'utf8')
    task = JSON.parse(raw)
  } catch (err) {
    console.error(`[validators-only] ERROR: Cannot parse task.json in ${runDir}: ${err.message}`)
    process.exit(1)
  }

  const featureId = caseOverride || task.feature_id || 'unknown'
  const fc = String(task.feature_classification || '').toLowerCase() === 'non_user_facing'
    ? 'non_user_facing' : 'user_facing'

  let content
  try {
    content = await loadFinalDraft(runDir)
  } catch (err) {
    console.error(`[validators-only] ERROR: ${err.message}`)
    process.exit(1)
  }

  console.error(`[validators-only] Running validators on ${featureId} (${fc})`)

  // Load coverage ledger JSON so final_layering runs with the same options as
  // production phase6. Ledger is optional — absence is treated as null.
  const coverageLedger = await loadCoverageLedgerForEval(runDir, featureId)
  const ctx = { coverageLedger }

  let allPassed = true
  let exitCode = 0

  for (const { name, fn } of FINAL_VALIDATORS) {
    let result
    try {
      result = fn(content, task, ctx)
    } catch (err) {
      console.error(`[validators-only] VALIDATOR THREW: ${name} — ${err.message}`)
      console.error(err.stack)
      process.exit(2)
    }
    const icon = result.ok ? '✓' : '✗'
    console.log(`${icon} ${name}${result.ok ? '' : `: ${result.failures.join('; ')}`}`)
    if (!result.ok) { allPassed = false; exitCode = 1 }
  }

  process.exit(allPassed ? 0 : exitCode)
}

// I/O: --golden-oracle <KEY> early-exit — resolves the plan (latest phase6
// draft in --run-dir) + the golden (resolved inside scoreGoldenOracle from
// featureId), scores it, and writes eval/golden_oracle_<KEY>.json. Errors from
// scoreGoldenOracle (e.g. GOLDEN_ORACLE_MISSING_EVIDENCE) are intentionally
// not caught here — they propagate to main()'s top-level catch.
async function runGoldenOracleOnly(runDir, featureId) {
  let planMarkdown
  try {
    planMarkdown = await loadFinalDraft(runDir)
  } catch (err) {
    console.error(`[golden-oracle] ERROR: ${err.message}`)
    process.exit(1)
  }

  const score = await scoreGoldenOracle({ featureId, planMarkdown, runDir })
  const evalDir = join(runDir, 'eval')
  await mkdir(evalDir, { recursive: true })
  const outPath = join(evalDir, `golden_oracle_${featureId}.json`)
  await writeFile(outPath, JSON.stringify(score, null, 2) + '\n', 'utf8')

  console.log(JSON.stringify(score, null, 2))
  console.error(`[golden-oracle] wrote ${outPath}`)
  process.exit(0)
}

// Pure: extract the output_file path from a SPAWN_MANIFEST manifest file
function getManifestOutputFile(manifestPath) {
  try {
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    return dispatchOf(manifest.requests?.[0]).args?.output_file ?? null
  } catch {
    return null
  }
}

// I/O: poll until the output file exists and is non-empty, or timeout
async function waitForOutputFile(filePath) {
  const start = Date.now()
  while (Date.now() - start < AGENT_WAIT_TIMEOUT) {
    try {
      const { size } = statSync(filePath)
      if (size > 0) return
    } catch { /* file not yet written */ }
    await new Promise((resolve) => setTimeout(resolve, 3000))
  }
  throw new Error(`Timeout (${AGENT_WAIT_TIMEOUT / 1000}s) waiting for agent output: ${filePath}`)
}

// I/O: run a phase subprocess once
function spawnPhaseOnce(phaseId, featureId, runDir, fixtureDir) {
  const extraArgs = phaseId === 'phase7' ? ['--dry-run'] : []
  const result = spawnSync(
    process.execPath,
    [PHASE_CLI, phaseId, featureId, runDir, ...extraArgs],
    {
      cwd: SKILL_ROOT,
      timeout: PHASE_TIMEOUT,
      env: { ...process.env, EVAL_FIXTURES_DIR: fixtureDir },
      encoding: 'utf8',
    }
  )
  if (result.signal) {
    return { ok: false, manifestPath: null, error: `Killed by signal ${result.signal} (timeout?)`, stdout: '', stderr: result.stderr || '' }
  }
  const stdout = result.stdout || ''
  const manifestLine = stdout.split('\n').find((l) => l.startsWith('SPAWN_MANIFEST:'))
  const manifestPath = manifestLine ? manifestLine.slice('SPAWN_MANIFEST:'.length).trim() : null
  return { ok: result.status === 0 && !manifestPath, manifestPath, status: result.status, stdout, stderr: result.stderr || '' }
}

// I/O: run a phase, handling SPAWN_MANIFEST by waiting for the agent output then re-running
async function runPhaseAsync(phaseId, featureId, runDir, fixtureDir) {
  let result = spawnPhaseOnce(phaseId, featureId, runDir, fixtureDir)

  if (result.manifestPath) {
    // Relay SPAWN_MANIFEST to the outer orchestrator (Claude Code / Copilot sees this in stdout)
    process.stdout.write(`SPAWN_MANIFEST: ${result.manifestPath}\n`)
    process.stderr.write(`[eval] ${phaseId}: agent dispatched — waiting for output (up to ${AGENT_WAIT_TIMEOUT / 1000}s)…\n`)

    const outputFile = getManifestOutputFile(result.manifestPath)
    if (!outputFile) {
      return { ok: false, error: `Cannot read output_file from manifest: ${result.manifestPath}`, stdout: result.stdout, stderr: result.stderr }
    }

    try {
      await waitForOutputFile(outputFile)
    } catch (err) {
      return { ok: false, error: err.message, stdout: result.stdout, stderr: result.stderr }
    }

    // Re-run: now that the output file exists, the phase skips spawning and runs post-validation
    process.stderr.write(`[eval] ${phaseId}: output ready — re-running for post-validation\n`)
    result = spawnPhaseOnce(phaseId, featureId, runDir, fixtureDir)
  }

  if (!result.ok) {
    return { ok: false, status: result.status, stdout: result.stdout, stderr: result.stderr, error: `Phase ${phaseId} failed (exit ${result.status}): ${result.stderr.slice(-300)}` }
  }
  return { ok: true, status: result.status, stdout: result.stdout, stderr: result.stderr }
}

// Wraps runPhaseAsync to also pull the structured validators from the
// post-validation record. The round loop needs validators to seed feedback.
async function runPhaseOnceForHarness({ phaseId, featureId, runDir, fixtureDir }) {
  const t0 = Date.now()
  const raw = await runPhaseAsync(phaseId, featureId, runDir, fixtureDir)
  const duration_ms = Date.now() - t0
  const record = await loadPostValidationRecord(runDir, phaseId)
  const validators = record?.validators ?? []
  return {
    ok: raw.ok,
    error: raw.error || null,
    duration_ms,
    validators,
  }
}

// I/O: write feedback file then bump task.<phase>_round in task.json.
async function handleRoundFailure({ phaseId, runDir, round, validators }) {
  await writeFeedbackFile({ runDir, phaseId, round, validators })
  await bumpTaskPhaseRound(runDir, phaseId)
}

async function scoreCase(featureId, runDir) {
  const finalPath = join(runDir, 'qa_plan_final.md')
  const taskPath = join(runDir, 'task.json')
  let content, task
  try {
    ;[content, task] = await Promise.all([
      readFile(finalPath, 'utf8'),
      readFile(taskPath, 'utf8').then(JSON.parse),
    ])
  } catch (err) {
    return { ok: false, error: `Cannot read outputs: ${err.message}`, validators: {} }
  }
  // Load coverage ledger so scoring matches production phase6 behaviour.
  const coverageLedger = await loadCoverageLedgerForEval(runDir, featureId)
  const ctx = { coverageLedger }
  const validators = {}
  let allPassed = true
  for (const { name, fn } of FINAL_VALIDATORS) {
    const r = fn(content, task, ctx)
    validators[name] = { ok: r.ok, failures: r.failures || [] }
    if (!r.ok) allPassed = false
  }
  return { ok: allPassed, validators }
}

async function runCase(caseEntry, phases, allowStale, runDirOverride = null) {
  const featureId = caseEntry.id ?? caseEntry.feature_id
  const fixtureDir = join(FIXTURE_BASE, featureId)
  // When resuming an existing run, skip fixture setup phases (0-2 already done)
  const runDir = runDirOverride ?? mkdtempSync(join(tmpdir(), `eval-${featureId}-`))
  const effectivePhases = runDirOverride ? phases.filter((p) => !['phase0', 'phase1', 'phase2'].includes(p)) : phases
  const result = { feature_id: featureId, fixture_dir: fixtureDir, run_dir: runDir, phases: {}, score: null, ok: true, error: null }

  try {
    const { ok, failures } = await validateManifest(fixtureDir)
    if (!ok) { result.ok = false; result.error = `Fixture manifest invalid: ${failures.join('; ')}`; return result }
  } catch (err) {
    result.ok = false; result.error = `Cannot read fixture: ${err.message}`; return result
  }

  if (!allowStale) {
    const { stale, stored, current } = await checkGeneratorCodeHash(fixtureDir, SKILL_ROOT)
    if (stale) {
      result.ok = false
      result.error = `Fixture is stale (generator_code_hash mismatch). stored=${stored.slice(0, 12)}… current=${current.slice(0, 12)}… Re-run generate-fixture.sh or pass --allow-stale.`
      return result
    }
  }

  for (const phaseId of effectivePhases) {
    // Cost tracking — eval fixtures typically run each phase exactly once so
    // attempt stays 1; if a future fixture stores a phase*_round counter we
    // honour it. Hook calls are fire-and-forget — any failure is logged but
    // never aborts the eval run.
    let attempt = 1
    try {
      const taskJson = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
      const ROUND_TRACKED = ['phase4a', 'phase4b', 'phase5a', 'phase5b', 'phase6']
      if (ROUND_TRACKED.includes(phaseId)) {
        // Use getNextPhaseRound (current + 1) to match the artifact index that
        // runPhase.mjs will write. taskJson may be stale on first call but
        // round 0 → attempt 1 is correct for a fresh run.
        const current = Number(taskJson?.[`${phaseId}_round`] || 0)
        attempt = current + 1
      }
    } catch { /* default 1 */ }
    try { await cmdStartEnd('start', runDir, phaseId, attempt) }
    catch (err) { process.stderr.write(`[eval] cost start failed (non-fatal): ${err.message}\n`) }
    const t0 = Date.now()
    let loopResult = null
    let phaseResult

    if (RETRY_PHASES.has(phaseId)) {
      const maxRounds = getPhaseMaxRoundsForEval(phaseId)
      loopResult = await runPhaseWithRetries({
        phaseId, featureId, runDir, fixtureDir,
        maxRounds,
        runPhaseOnce: runPhaseOnceForHarness,
        postFailureHook: handleRoundFailure,
      })
      phaseResult = {
        ok: loopResult.ok,
        status: loopResult.ok ? 0 : 1,
        stdout: '',
        stderr: '',
        error: loopResult.ok
          ? null
          : `Phase ${phaseId} exhausted ${loopResult.finalRound} round(s). See eval/failure_report_${phaseId}.md`,
      }
      if (loopResult.ok) {
        await deleteFeedbackFile({ runDir, phaseId })
      } else {
        const report = renderFailureReport({
          phaseId, featureId, maxRounds, rounds: loopResult.rounds,
        })
        await writeFailureReportFile({ runDir, phaseId, report })
        process.stderr.write(`\n===== ${phaseId.toUpperCase()} FAILURE REPORT =====\n${report}\n=====\n`)
      }
    } else {
      phaseResult = await runPhaseAsync(phaseId, featureId, runDir, fixtureDir)
    }

    const durationMs = Date.now() - t0
    phaseResult.duration_ms = durationMs
    try { await cmdStartEnd('end', runDir, phaseId, attempt) }
    catch (err) { process.stderr.write(`[eval] cost end failed (non-fatal): ${err.message}\n`) }

    // Per-phase evaluation runs after each phase that has a registered
    // evaluator. Failures here are observability — they do not abort the run.
    if (hasEvaluator(phaseId)) {
      try {
        const evaluation = await evaluatePhase({
          phaseId, featureId, runDir, durationMs,
        })
        phaseResult.evaluation = evaluation
      } catch (err) {
        // evaluatePhase() is intended to never throw, but guard defensively.
        // Use a contract-shaped object so aggregation/dashboard see a stable
        // validators array (pass_rate computable) rather than an opaque blob.
        phaseResult.evaluation = {
          phase: phaseId,
          missing: false,
          quantitative: {},
          validators: [{ name: 'evaluator_error', ok: false, failures: [`evaluatePhase threw: ${err.message}`] }],
          artifact_paths: [],
          notes: [err.stack || ''],
        }
      }
    }

    // Merge rounds[] into eval/<phase>.json (if we ran a retry loop)
    if (loopResult) {
      const evalPath = join(runDir, 'eval', `${phaseId}.json`)
      try {
        const existing = JSON.parse(await readFile(evalPath, 'utf8'))
        existing.rounds = loopResult.rounds
        existing.round1_ok = Boolean(loopResult.rounds[0]?.ok)
        existing.final_round = loopResult.finalRound
        existing.rescue = loopResult.rescue
        existing.exhausted = loopResult.exhausted
        await writeFile(evalPath, JSON.stringify(existing, null, 2) + '\n', 'utf8')
      } catch (err) {
        // eval file may be absent if evaluatePhase was skipped; that's fine.
        // Surface any other failure (parse error, EACCES, etc.) so it is not
        // silently swallowed — the retry loop still continues either way.
        if (err.code !== 'ENOENT') {
          process.stderr.write(`[eval] failed to merge rounds[] into ${evalPath}: ${err.message}\n`)
        }
      }
      phaseResult.round_summary = {
        final_round: loopResult.finalRound,
        rescue: loopResult.rescue,
        exhausted: loopResult.exhausted,
      }
    }

    result.phases[phaseId] = phaseResult
    if (!phaseResult.ok) {
      result.ok = false
      result.error = phaseResult.error ?? `Phase ${phaseId} failed (exit ${phaseResult.status}): ${String(phaseResult.stderr || '').slice(-300)}`
      // Even on failure, finalize any pending LLM grades for phases that did complete
      await finalizeLlmGradesSafely(result, runDir)
      await aggregateCostSafely(result, runDir, featureId)
      return result
    }
  }

  // Resolve any in-flight LLM grader promises before returning
  await finalizeLlmGradesSafely(result, runDir)

  if (phases.includes('phase7')) {
    result.score = await scoreCase(featureId, runDir)
    if (!result.score.ok) result.ok = false
  }

  await aggregateCostSafely(result, runDir, featureId)
  return result
}

async function aggregateCostSafely(result, runDir, featureId) {
  try {
    await cmdAggregate(runDir, featureId)
    result.cost_report_path = join(runDir, 'cost_report.json')
  } catch (err) {
    process.stderr.write(`[eval] cost aggregate failed (non-fatal): ${err.message}\n`)
  }
}

async function finalizeLlmGradesSafely(result, runDir) {
  const phaseResults = {}
  for (const [phaseId, pr] of Object.entries(result.phases)) {
    if (pr?.evaluation?.llm_grader_promise) phaseResults[phaseId] = pr.evaluation
  }
  if (Object.keys(phaseResults).length === 0) return
  try {
    await finalizeLlmGrades({ phaseResults, runDir })
  } catch (err) {
    process.stderr.write(`[eval] LLM grader finalisation failed (non-fatal): ${err.message}\n`)
  }
}

async function main() {
  process.env.FQPO_AUTO_SKIP_ISSUES = process.env.FQPO_AUTO_SKIP_ISSUES || 'true'
  const args = process.argv.slice(2)
  const validatorsOnly = args.includes('--validators-only')
  const runDirArg = args.includes('--run-dir') ? args[args.indexOf('--run-dir') + 1] : null
  const caseFilter = args.includes('--case') ? args[args.indexOf('--case') + 1] : null
  const goldenOracleKey = args.includes('--golden-oracle') ? args[args.indexOf('--golden-oracle') + 1] : null

  if (validatorsOnly) {
    if (!runDirArg) {
      console.error('[validators-only] ERROR: --validators-only requires --run-dir <path>')
      process.exit(1)
    }
    await runValidatorsOnly(runDirArg, caseFilter)
    return
  }

  if (goldenOracleKey) {
    if (!runDirArg) {
      console.error('[golden-oracle] ERROR: --golden-oracle requires --run-dir <path>')
      process.exit(1)
    }
    await runGoldenOracleOnly(runDirArg, goldenOracleKey)
    return
  }

  const runDirOverride = runDirArg
  const dryRun = args.includes('--dry-run')
  const allowStale = args.includes('--allow-stale')
  const phases = dryRun ? DRY_RUN_PHASES : FULL_PHASES

  if (runDirOverride && !existsSync(join(runDirOverride, 'task.json'))) {
    console.error(
      `[eval] ERROR: --run-dir ${runDirOverride} has no task.json. ` +
      `Resume requires a run dir previously created by running eval without --run-dir (phases 0-2 must complete first).`
    )
    process.exit(1)
  }

  const raw = JSON.parse(await readFile(resolve(resolveCasesFile(args)), 'utf8'))
  const cases = (raw.cases || []).filter((c) => !caseFilter || (c.id ?? c.feature_id) === caseFilter)
  if (cases.length === 0) {
    console.error(`No cases found${caseFilter ? ` matching --case ${caseFilter}` : ''}`)
    process.exit(1)
  }

  if (runDirOverride && cases.length > 1) {
    console.error(`[eval] ERROR: --run-dir can only be used with a single case (use --case). Got ${cases.length} cases.`)
    process.exit(1)
  }
  if (runDirOverride) {
    console.error(`[eval] Resuming from existing run dir: ${runDirOverride}`)
  }
  console.error(`[eval] Running ${cases.length} case(s), phases: ${phases.join(', ')}${dryRun ? ' (dry-run)' : ''}`)

  const results = await Promise.all(cases.map((c) => runCase(c, phases, allowStale, runDirOverride)))
  const allPassed = results.every((r) => r.ok)
  const report = { ok: allPassed, dry_run: dryRun, cases: results, generated_at: new Date().toISOString() }

  console.log(JSON.stringify(report, null, 2))
  for (const r of results) {
    const icon = r.ok ? '✓' : '✗'
    console.error(`${icon} ${r.feature_id}${r.ok ? '' : ` — ${r.error}`}`)
    for (const [phaseId, pr] of Object.entries(r.phases || {})) {
      const phaseIcon = pr.ok ? '✓' : '✗'
      if (pr.round_summary) {
        const { final_round, rescue, exhausted } = pr.round_summary
        const tag = exhausted
          ? `exhausted ${final_round} rounds — see eval/failure_report_${phaseId}.md`
          : rescue
          ? `round ${final_round}/${getMaxRounds()}, rescue`
          : ''
        console.error(`  ${phaseIcon} ${phaseId}${tag ? ` (${tag})` : ''}`)
      } else {
        console.error(`  ${phaseIcon} ${phaseId}`)
      }
    }
    if (r.score) {
      for (const [name, v] of Object.entries(r.score.validators || {})) {
        console.error(`  ${v.ok ? '✓' : '✗'} ${name}${v.ok ? '' : `: ${v.failures.join(', ')}`}`)
      }
    }
  }

  process.exit(allPassed ? 0 : 1)
}

// import.meta.url guard — prevents vitest from invoking main on import
if (isMainModule(import.meta.url)) {
  main().catch((err) => { console.error(err.message); process.exit(1) })
}
