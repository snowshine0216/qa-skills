import {
  existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnResilient } from '../../../../../../test-support/spawnResilient.mjs'
import { NODE_TIMEOUT_MS } from '../../../../../../test-support/childTimeouts.mjs'
import { defaultTask } from '../../../lib/run-context/workflowState.mjs'
import { defaultRun } from '../../../lib/run-context/runIdentity.mjs'

const FIXTURE_DIR = dirname(fileURLToPath(import.meta.url))
export const RUNSTAGE = resolve(FIXTURE_DIR, '../../../lib/pipeline/runStage.mjs')
const FIXED_TIME = '2026-09-28T01:00:00.000Z'
const FIXED_CLOCK_PRELOAD = `data:text/javascript,${encodeURIComponent(`
  const NativeDate = globalThis.Date;
  const fixedTime = NativeDate.parse(${JSON.stringify(FIXED_TIME)});
  globalThis.Date = class extends NativeDate {
    constructor(...args) { super(...(args.length === 0 ? [fixedTime] : args)); }
    static now() { return fixedTime; }
  };
`)}`

export function makeFinalReportRun(prefix) {
  return mkdtempSync(join(tmpdir(), prefix))
}

export function removeFinalReportRun(runDir) {
  rmSync(runDir, { recursive: true, force: true })
}

export function readRunJson(runDir, name) {
  return JSON.parse(readFileSync(join(runDir, name), 'utf8'))
}

export function writeRunJson(runDir, name, value) {
  writeFileSync(join(runDir, name), JSON.stringify(value))
}

export function setupReadyForFinalReport(runDir, runId = 'FR-1') {
  const task = defaultTask(runId, '/plan.md', null, {})
  task.scenarios = [
    { id: 'scenario-01', title: 'A', priority: 'P1', status: 'pass', steps_total: 2, steps_pass: 2 },
    { id: 'scenario-02', title: 'B', priority: 'P2', status: 'fail', steps_total: 3, steps_pass: 1 },
  ]
  for (const key of Object.keys(task.stages)) task.stages[key].status = 'completed'
  task.stages.final_report.status = 'pending'
  writeRunJson(runDir, 'task.json', task)
  writeRunJson(runDir, 'run.json', {
    ...defaultRun(runId), strategy_test_run_dir: '/runs/strategy/test-1',
  })
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeRunJson(runDir, 'context/environment.json', { envs: {}, project: runId, headless: true })
  writeFileSync(join(runDir, 'lessons_learned.md'), '# lessons')
  writeScenarioResult(runDir, 'scenario-01', 'pass', 2, 2)
  writeScenarioResult(runDir, 'scenario-02', 'fail', 3, 1)
}

export function writeScenarioResult(runDir, id, status, stepsTotal, stepsPass) {
  mkdirSync(join(runDir, 'scenarios', id), { recursive: true })
  writeRunJson(runDir, `scenarios/${id}/result.json`, {
    scenario_id: id, status, steps_total: stepsTotal, steps_pass: stepsPass,
  })
}

function spawnFinalReportCli(runDir, runId, env, prefix = []) {
  return spawnResilient(process.execPath, [...prefix, RUNSTAGE, 'final_report', runDir], {
    env: { ...process.env, RUN_ID: runId, ...env }, encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
  })
}

export function runFinalReportCli(runDir, runId = 'FR-1', env = {}) {
  return spawnFinalReportCli(runDir, runId, env)
}

export function runFinalReportCliAtFixedTime(runDir, runId = 'FR-1', env = {}) {
  return spawnFinalReportCli(runDir, runId, env, ['--import', FIXED_CLOCK_PRELOAD])
}

export function readFinalReportPrompt(runDir) {
  const path = join(runDir, 'spawn_manifest_final_report.json')
  if (!existsSync(path)) throw new Error(`missing final-report spawn manifest: ${path}`)
  return readRunJson(runDir, 'spawn_manifest_final_report.json').requests[0]?.dispatch?.args?.task ?? ''
}
