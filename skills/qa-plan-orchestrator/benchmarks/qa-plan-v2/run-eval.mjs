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
import { mkdtempSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { checkGeneratorCodeHash, validateManifest } from '../../scripts/lib/evalFixtures.mjs'
import {
  validateE2EMinimum,
  validateExecutableSteps,
  validateFinalLayering,
  validateXMindMarkHierarchy,
} from '../../scripts/lib/qaPlanValidators.mjs'

const SKILL_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const PHASE_CLI = 'scripts/lib/runPhase.mjs'
const CASES_FILE = join(SKILL_ROOT, 'benchmarks', 'qa-plan-v2', 'cases.json')
const FIXTURE_BASE = join(SKILL_ROOT, 'benchmarks', 'qa-plan-v2', 'fixtures')
const PHASE_TIMEOUT = 5 * 60 * 1000

const FULL_PHASES = ['phase0', 'phase1', 'phase2', 'phase3', 'phase4a', 'phase4b', 'phase5a', 'phase5b', 'phase6', 'phase7']
const DRY_RUN_PHASES = ['phase0', 'phase1', 'phase2']

const FINAL_VALIDATORS = [
  { name: 'xmind_hierarchy', fn: (content, _task) => validateXMindMarkHierarchy(content) },
  { name: 'executable_steps', fn: (content, _task) => validateExecutableSteps(content) },
  { name: 'final_layering', fn: (content, _task) => validateFinalLayering(content) },
  { name: 'e2e_minimum', fn: (content, task) => {
    const fc = String(task.feature_classification || '').toLowerCase() === 'non_user_facing'
      ? 'non_user_facing' : 'user_facing'
    return validateE2EMinimum(content, { featureClassification: fc })
  }},
]

function runPhaseSync(phaseId, featureId, runDir, fixtureDir) {
  const extraArgs = phaseId === 'phase7' ? ['--dry-run'] : []
  const result = spawnSync(
    process.execPath,
    [PHASE_CLI, phaseId, featureId, runDir, ...extraArgs],
    { cwd: SKILL_ROOT, timeout: PHASE_TIMEOUT, env: { ...process.env, EVAL_FIXTURES_DIR: fixtureDir }, encoding: 'utf8' }
  )
  if (result.signal) {
    return { ok: false, error: `Killed by signal ${result.signal} (timeout?)`, stdout: '', stderr: result.stderr || '' }
  }
  const stdout = result.stdout || ''
  if (result.status === 0 && stdout.includes('SPAWN_MANIFEST:')) {
    return { ok: false, error: 'Unexpected SPAWN_MANIFEST: in eval mode — agent dispatch leaked out', stdout, stderr: result.stderr || '' }
  }
  return { ok: result.status === 0, status: result.status, stdout, stderr: result.stderr || '' }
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
  const validators = {}
  let allPassed = true
  for (const { name, fn } of FINAL_VALIDATORS) {
    const r = fn(content, task)
    validators[name] = { ok: r.ok, failures: r.failures || [] }
    if (!r.ok) allPassed = false
  }
  return { ok: allPassed, validators }
}

async function runCase(caseEntry, phases, allowStale) {
  const { feature_id: featureId } = caseEntry
  const fixtureDir = join(FIXTURE_BASE, featureId)
  const runDir = mkdtempSync(join(tmpdir(), `eval-${featureId}-`))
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

  for (const phaseId of phases) {
    const phaseResult = runPhaseSync(phaseId, featureId, runDir, fixtureDir)
    result.phases[phaseId] = phaseResult
    if (!phaseResult.ok) {
      result.ok = false
      result.error = `Phase ${phaseId} failed (exit ${phaseResult.status}): ${phaseResult.stderr.slice(-300)}`
      return result
    }
  }

  if (phases.includes('phase7')) {
    result.score = await scoreCase(featureId, runDir)
    if (!result.score.ok) result.ok = false
  }

  return result
}

async function main() {
  const args = process.argv.slice(2)
  const caseFilter = args.includes('--case') ? args[args.indexOf('--case') + 1] : null
  const dryRun = args.includes('--dry-run')
  const allowStale = args.includes('--allow-stale')
  const phases = dryRun ? DRY_RUN_PHASES : FULL_PHASES

  const raw = JSON.parse(await readFile(CASES_FILE, 'utf8'))
  const cases = (raw.cases || []).filter((c) => !caseFilter || c.feature_id === caseFilter)
  if (cases.length === 0) {
    console.error(`No cases found${caseFilter ? ` matching --case ${caseFilter}` : ''}`)
    process.exit(1)
  }

  console.error(`[eval] Running ${cases.length} case(s), phases: ${phases.join(', ')}${dryRun ? ' (dry-run)' : ''}`)

  const results = await Promise.all(cases.map((c) => runCase(c, phases, allowStale)))
  const allPassed = results.every((r) => r.ok)
  const report = { ok: allPassed, dry_run: dryRun, cases: results, generated_at: new Date().toISOString() }

  console.log(JSON.stringify(report, null, 2))
  for (const r of results) {
    const icon = r.ok ? '✓' : '✗'
    console.error(`${icon} ${r.feature_id}${r.ok ? '' : ` — ${r.error}`}`)
    if (r.score) {
      for (const [name, v] of Object.entries(r.score.validators || {})) {
        console.error(`  ${v.ok ? '✓' : '✗'} ${name}${v.ok ? '' : `: ${v.failures.join(', ')}`}`)
      }
    }
  }

  process.exit(allPassed ? 0 : 1)
}

// import.meta.url guard — prevents vitest from invoking main on import
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => { console.error(err.message); process.exit(1) })
}
