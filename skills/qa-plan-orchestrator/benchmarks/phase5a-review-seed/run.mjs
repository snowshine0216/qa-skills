#!/usr/bin/env node
/**
 * Phase 5a review-seed paired experiment CLI.
 * Dispatch uses orchestrator spawn (OrchestratorSpawnSignal) — never shells out to an agent CLI.
 */
import { createHash } from 'node:crypto'
import { access, cp, mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isMainModule } from '../../../../lib/isMainModule.mjs'
import { resolveMainRepoRoot } from '../../../../lib/run-trace/paths.mjs'
import { OrchestratorSpawnSignal } from '../../scripts/lib/spawnAgents.mjs'
import { runSpawnPhase } from '../../scripts/lib/spawn/runSpawnPhase.mjs'
import { evaluate as evaluatePhase5a } from '../qa-plan-v2/perPhase/phase5a.mjs'
import {
  compareExperiment,
  renderComparisonMarkdown,
  verifyExitGates,
} from './lib/comparison.mjs'
import {
  completeExecution,
  createExperimentState,
  experimentComplete,
  markDispatch,
  nextPendingExecution,
  readExperimentState,
  statePathFor,
  writeExperimentState,
} from './lib/experimentState.mjs'
import { snapshotPrePhase5aRun, assertFixtureUnchanged } from './lib/fixtureSnapshot.mjs'
import { collectPhase5aMetrics } from './lib/metrics.mjs'
import { attestCohortDigests } from './lib/attestation.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const CONFIG_PATH = join(__dirname, 'config.json')

function parseArgs(argv) {
  const [command, ...rest] = argv
  const options = { command }
  for (let i = 0; i < rest.length; i += 1) {
    const name = rest[i]
    if (!name.startsWith('--')) throw new Error(`unexpected argument: ${name}`)
    options[name.slice(2).replace(/-([a-z])/g, (_, char) => char.toUpperCase())] = rest[++i]
  }
  return options
}

async function loadConfig() {
  return JSON.parse(await readFile(CONFIG_PATH, 'utf8'))
}

function experimentRoot(mainRoot, experimentId) {
  return join(mainRoot, 'output/eval-harness/phase5a-review-seed', experimentId)
}

function fixturesRoot(mainRoot) {
  return join(mainRoot, 'output/eval-harness/phase5a-review-seed/fixtures')
}

async function pathExists(path) {
  try {
    await access(path)
    return true
  } catch {
    return false
  }
}

async function resolveSourceRunDir(mainRoot, entry, sourceRoot) {
  const candidates = []
  if (entry.path) candidates.push(entry.path)
  if (sourceRoot && entry.relative_hint) candidates.push(join(sourceRoot, entry.relative_hint))
  if (entry.relative_hint) candidates.push(join(mainRoot, entry.relative_hint))
  for (const candidate of candidates.filter(Boolean)) {
    if (await pathExists(join(candidate, 'task.json'))) return candidate
  }
  throw new Error(
    `SOURCE_RUN_MISSING: ${entry.id} (pass --source-root or config source_root/path; no hardcoded default)`,
  )
}

async function digestFile(path) {
  return createHash('sha256').update(await readFile(path)).digest('hex')
}

function requireAttestedDigests(env = process.env) {
  const digests = {
    code: null,
    agent: 'orchestrator-dispatch',
    model: env.PHASE5A_EXPERIMENT_MODEL || null,
    runtime: env.PHASE5A_EXPERIMENT_RUNTIME || 'orchestrator',
    evaluator: null,
  }
  return digests
}

export async function prepareExperiment({ mainRoot, experimentId, config, sourceRoot }) {
  const root = experimentRoot(mainRoot, experimentId)
  if (await pathExists(statePathFor(root))) {
    throw new Error(`experiment already prepared: ${experimentId}`)
  }
  await mkdir(root, { recursive: true })
  const fixtures = []
  for (const entry of config.source_runs) {
    const sourceRunDir = await resolveSourceRunDir(
      mainRoot,
      entry,
      sourceRoot || config.source_root || null,
    )
    const fixtureDir = join(fixturesRoot(mainRoot), entry.id)
    const manifest = await snapshotPrePhase5aRun({ sourceRunDir, fixtureDir, mainRoot })
    await assertFixtureUnchanged(fixtureDir, manifest)
    fixtures.push({
      id: entry.id,
      fixture_digest: manifest.fixture_digest,
      path: fixtureDir,
      manifest,
    })
    await writeFile(
      join(root, `fixture-${entry.id}.manifest.json`),
      `${JSON.stringify(manifest, null, 2)}\n`,
      'utf8',
    )
  }
  const digests = {
    ...requireAttestedDigests(),
    code: await digestFile(join(__dirname, 'lib/fixtureSnapshot.mjs')),
    evaluator: await digestFile(join(__dirname, '../qa-plan-v2/perPhase/phase5a.mjs')),
  }
  const attest = attestCohortDigests(digests)
  if (!attest.ok) {
    throw new Error(`UNATTESTED_COHORT: ${attest.failures.join('; ')} (set PHASE5A_EXPERIMENT_MODEL)`)
  }
  const state = createExperimentState({
    experimentId,
    fixtures,
    counterbalance: config.counterbalance,
    digests,
  })
  await writeExperimentState(statePathFor(root), state)
  return { experiment_id: experimentId, fixtures: fixtures.map((f) => f.id), executions: state.schedule.length }
}

async function loadFixtureManifest(fixture) {
  if (fixture.manifest) return fixture.manifest
  return JSON.parse(await readFile(join(fixture.path, 'fixture_manifest.json'), 'utf8'))
}

async function materializeExecution(state, execution, root) {
  if (execution.run_dir && await pathExists(execution.run_dir)) return { state, execution }
  const fixture = state.fixtures.find((f) => f.id === execution.fixture_id)
  const manifest = await loadFixtureManifest(fixture)
  await assertFixtureUnchanged(fixture.path, manifest)
  const runDir = join(root, 'runs', execution.execution_id)
  await mkdir(dirname(runDir), { recursive: true })
  if (!(await pathExists(runDir))) {
    await cp(fixture.path, runDir, { recursive: true })
  }
  const taskPath = join(runDir, 'task.json')
  const task = JSON.parse(await readFile(taskPath, 'utf8'))
  task.phase5a_review_seed_enabled = execution.arm === 'treatment'
  if (task.latest_draft_path && !String(task.latest_draft_path).startsWith(runDir)) {
    const base = String(task.latest_draft_path).split(/[/\\]/).slice(-2).join('/')
    task.latest_draft_path = join(runDir, base.includes('drafts/') ? base : join('drafts', base))
  }
  await writeFile(taskPath, `${JSON.stringify(task, null, 2)}\n`, 'utf8')
  const nextState = {
    ...state,
    schedule: state.schedule.map((row) => (
      row.execution_id === execution.execution_id ? { ...row, run_dir: runDir, status: 'running' } : row
    )),
  }
  return {
    state: nextState,
    execution: nextState.schedule.find((row) => row.execution_id === execution.execution_id),
  }
}

async function finishExecution(state, execution, root, featureId) {
  const metrics = await collectPhase5aMetrics(execution.run_dir)
  let quality = { deterministic_ok: false, grader: { actionability: null, citation: null } }
  const prevOpaque = process.env.PHASE5A_GRADER_OPAQUE_CASE_ID
  process.env.PHASE5A_GRADER_OPAQUE_CASE_ID = execution.opaque_case_id
  try {
    const evaluation = await evaluatePhase5a({ runDir: execution.run_dir, featureId })
    quality.deterministic_ok = !evaluation.missing && evaluation.validators.every((v) => v.ok)
  } catch {
    quality.deterministic_ok = false
  } finally {
    if (prevOpaque === undefined) delete process.env.PHASE5A_GRADER_OPAQUE_CASE_ID
    else process.env.PHASE5A_GRADER_OPAQUE_CASE_ID = prevOpaque
  }
  // Blind grader scores are filled by complete --grader-scores when available.
  if (execution.quality?.grader) quality = { ...quality, grader: execution.quality.grader }

  const digestOk = state.digests
    && execution.fixture_digest
    && state.fixtures.find((f) => f.id === execution.fixture_id)?.fixture_digest === execution.fixture_digest
  const attest = attestCohortDigests(state.digests)
  const invalidReason = !attest.ok
    ? attest.failures[0]
    : (!digestOk
      ? 'fixture digest mismatch'
      : (!metrics.token_measurement_complete ? 'incomplete token measurement' : null))

  const next = completeExecution(state, execution.execution_id, {
    metrics,
    quality,
    halt_reason: metrics.halt_reason,
    run_dir: execution.run_dir,
    invalid: Boolean(invalidReason),
    invalid_reason: invalidReason,
  })
  // Attach flattened metrics onto schedule row for compareExperiment
  next.schedule = next.schedule.map((row) => {
    if (row.execution_id !== execution.execution_id) return row
    return {
      ...row,
      tokens_total: metrics.tokens_total,
      wall_time_ms: metrics.wall_time_ms,
      token_measurement_complete: metrics.token_measurement_complete,
      cache: metrics.cache,
      halt_reason: metrics.halt_reason,
      quality,
      digests: state.digests,
    }
  })
  await writeExperimentState(statePathFor(root), next)
  return next
}

export async function dispatchNext({ mainRoot, experimentId, config }) {
  const root = experimentRoot(mainRoot, experimentId)
  let state = await readExperimentState(statePathFor(root))
  if (experimentComplete(state)) {
    return { status: 'EXPERIMENT_COMPLETE', experiment_id: experimentId }
  }
  let execution = nextPendingExecution(state)
  ;({ state, execution } = await materializeExecution(state, execution, root))
  await writeExperimentState(statePathFor(root), state)

  const seedFlag = execution.arm === 'treatment' ? '1' : '0'
  process.env.FQPO_PHASE5A_REVIEW_SEED = seedFlag
  if (!execution.opaque_case_id) {
    throw new Error(`OPAQUE_CASE_ID_REQUIRED: ${execution.execution_id}`)
  }
  process.env.PHASE5A_GRADER_OPAQUE_CASE_ID = execution.opaque_case_id

  try {
    await runSpawnPhase(config.feature_id, execution.run_dir, 'phase5a')
  } catch (error) {
    if (error instanceof OrchestratorSpawnSignal) {
      const receipt = {
        kind: 'phase5a-spawn',
        manifest_path: error.manifestPath,
        arm: execution.arm,
        opaque_case_id: execution.opaque_case_id,
        at: new Date().toISOString(),
      }
      state = markDispatch(state, execution.execution_id, receipt)
      await writeExperimentState(statePathFor(root), state)
      return {
        status: 'SPAWN_MANIFEST',
        manifest_path: error.manifestPath,
        execution_id: execution.execution_id,
        arm: execution.arm,
        opaque_case_id: execution.opaque_case_id,
      }
    }
    // Phase halted / failed — still record metrics for the pair.
    state = await finishExecution(state, execution, root, config.feature_id)
    if (experimentComplete(state)) return { status: 'EXPERIMENT_COMPLETE', experiment_id: experimentId }
    return { status: 'EXECUTION_HALTED', execution_id: execution.execution_id, error: error.message }
  }

  state = await finishExecution(state, execution, root, config.feature_id)
  if (experimentComplete(state)) return { status: 'EXPERIMENT_COMPLETE', experiment_id: experimentId }
  return { status: 'EXECUTION_COMPLETE', execution_id: execution.execution_id }
}

export async function completePending({ mainRoot, experimentId, graderScores }) {
  const root = experimentRoot(mainRoot, experimentId)
  let state = await readExperimentState(statePathFor(root))
  const execution = nextPendingExecution(state)
  if (!execution) return { status: 'EXPERIMENT_COMPLETE', experiment_id: experimentId }
  if (graderScores) {
    const scores = JSON.parse(graderScores)
    state = {
      ...state,
      schedule: state.schedule.map((row) => (
        row.execution_id === execution.execution_id
          ? { ...row, quality: { ...(row.quality || {}), grader: scores } }
          : row
      )),
    }
  }
  // Resume path: clear pending and let next re-enter spawn.
  state = {
    ...state,
    schedule: state.schedule.map((row) => (
      row.execution_id === execution.execution_id
        ? { ...row, pending_dispatch: null, status: row.status === 'running' ? 'running' : row.status }
        : row
    )),
  }
  await writeExperimentState(statePathFor(root), state)
  return { status: 'ACK', execution_id: execution.execution_id }
}

export function executionsForCompare(state) {
  return state.schedule.map((row) => ({
    execution_id: row.execution_id,
    fixture_id: row.fixture_id,
    repetition: row.repetition,
    arm: row.arm,
    order: row.order,
    tokens_total: row.tokens_total ?? 0,
    wall_time_ms: row.wall_time_ms ?? 0,
    token_measurement_complete: row.token_measurement_complete === true,
    cache: row.cache || null,
    halt_reason: row.halt_reason || null,
    quality: row.quality || null,
    digests: row.digests || state.digests || null,
    invalid: row.invalid === true || row.status === 'invalid',
    invalid_reason: row.invalid_reason || null,
  }))
}

export async function writeReports({ mainRoot, experimentId, config }) {
  const root = experimentRoot(mainRoot, experimentId)
  const state = await readExperimentState(statePathFor(root))
  const executions = executionsForCompare(state)
  const report = compareExperiment(executions, {
    aggregateRatioMax: config.gates.aggregate_ratio_max,
    pairRatioMax: config.gates.pair_ratio_max,
    graderMin: config.gates.grader_min,
    graderDeltaFloor: config.gates.grader_delta_floor,
    digests: state.digests,
  })
  const md = renderComparisonMarkdown(report, { experimentId, executions })
  await writeFile(join(root, 'comparison.json'), `${JSON.stringify({ report, executions, digests: state.digests }, null, 2)}\n`, 'utf8')
  await writeFile(join(root, 'comparison.md'), md, 'utf8')
  return { report, path: join(root, 'comparison.md'), digests: state.digests }
}

async function assertAllFixturesUnchanged(state) {
  for (const fixture of state.fixtures) {
    const manifest = await loadFixtureManifest(fixture)
    await assertFixtureUnchanged(fixture.path, manifest)
  }
}

export async function verifyExperiment({ mainRoot, experimentId, config }) {
  const root = experimentRoot(mainRoot, experimentId)
  const state = await readExperimentState(statePathFor(root))
  if (!experimentComplete(state)) {
    return { ok: false, failures: ['experiment incomplete'] }
  }
  const attest = attestCohortDigests(state.digests)
  if (!attest.ok) {
    return { ok: false, failures: attest.failures }
  }
  await assertAllFixturesUnchanged(state)
  const { report, digests } = await writeReports({ mainRoot, experimentId, config })
  return verifyExitGates(report, { digests })
}

export async function runCli(argv = process.argv.slice(2), io = console) {
  const options = parseArgs(argv)
  const mainRoot = resolve(options.mainRoot || resolveMainRepoRoot())
  const config = await loadConfig()
  const experimentId = options.experimentId || config.experiment_id
  const sourceRoot = options.sourceRoot || config.source_root || null

  if (options.command === 'prepare') {
    const result = await prepareExperiment({ mainRoot, experimentId, config, sourceRoot })
    io.log(JSON.stringify(result, null, 2))
    return 0
  }
  if (options.command === 'next') {
    const result = await dispatchNext({ mainRoot, experimentId, config })
    if (result.status === 'SPAWN_MANIFEST') {
      io.log(`SPAWN_MANIFEST: ${result.manifest_path}`)
      io.log(JSON.stringify(result))
      return 0
    }
    if (result.status === 'EXPERIMENT_COMPLETE') {
      io.log('EXPERIMENT_COMPLETE')
      return 0
    }
    io.log(JSON.stringify(result))
    return 0
  }
  if (options.command === 'complete') {
    io.log(JSON.stringify(await completePending({
      mainRoot,
      experimentId,
      graderScores: options.graderScores,
    })))
    return 0
  }
  if (options.command === 'report') {
    const result = await writeReports({ mainRoot, experimentId, config })
    io.log(result.path)
    return 0
  }
  if (options.command === 'verify') {
    const result = await verifyExperiment({ mainRoot, experimentId, config })
    io.log(JSON.stringify(result, null, 2))
    return result.ok ? 0 : 1
  }
  throw new Error('usage: run.mjs <prepare|next|complete|report|verify> --experiment-id <id> [--source-root <path>]')
}

if (isMainModule(import.meta.url)) {
  runCli().then((code) => {
    process.exitCode = code
  }).catch((error) => {
    console.error(error.message)
    process.exitCode = 1
  })
}
