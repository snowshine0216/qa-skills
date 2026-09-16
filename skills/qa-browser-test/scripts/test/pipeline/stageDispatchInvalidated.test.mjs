import { afterEach, describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnResilient } from '../../../../../test-support/spawnResilient.mjs'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { defaultTask } from '../../lib/run-context/workflowState.mjs'
import { defaultRun } from '../../lib/run-context/runIdentity.mjs'
import { buildInvalidationMarker } from '../../lib/run-context/runInvalidation.mjs'
import { runInvalidateCli } from '../../lib/run-context/runInvalidationCli.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const CLI = join(HERE, '..', '..', 'lib', 'pipeline', 'runStage.mjs')
const NODE = process.execPath
const TWO_SPAWN_BUDGET_MS = 85000
const dirs = []

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

function writeJson(path, value) {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`)
}

function pendingTask() {
  return defaultTask('BCIN-S4', '/qa_plan.md', 'https://example.test', 'qa')
}

function completedTask() {
  const task = pendingTask()
  return {
    ...task,
    status: 'completed',
    stages: {
      ...task.stages,
      final_report: { ...task.stages.final_report, status: 'completed' },
    },
  }
}

function stateBytes(runDir) {
  const eventsPath = join(runDir, 'events.jsonl')
  return {
    task: readFileSync(join(runDir, 'task.json')),
    run: readFileSync(join(runDir, 'run.json')),
    events: existsSync(eventsPath) ? readFileSync(eventsPath) : Buffer.from(''),
  }
}

function seedMarkerRun(runDir) {
  const marker = buildInvalidationMarker({
    reasonBytes: Buffer.from('fixture revised\n'),
    reasonFile: 'reason.md',
    at: '2026-09-16T10:00:00.000Z',
  })
  mkdirSync(runDir, { recursive: true })
  writeJson(join(runDir, 'task.json'), pendingTask())
  writeJson(join(runDir, 'run.json'), {
    ...defaultRun('BCIN-S4'),
    strategy_test_run_dir: '/st',
    finalized_at: marker.at,
    invalidated: marker,
  })
  writeFileSync(join(runDir, 'events.jsonl'), `${JSON.stringify({ kind: 'start', stage: 'init', attempt: 1 })}\n`)
}

function seedCompletedRun(runDir, strategyTestRunDir) {
  mkdirSync(runDir, { recursive: true })
  writeJson(join(runDir, 'task.json'), completedTask())
  writeJson(join(runDir, 'run.json'), {
    ...defaultRun('BCIN-S4'),
    strategy_test_run_dir: strategyTestRunDir,
    finalized_at: '2026-09-16T09:00:00.000Z',
  })
}

function recordS4Refusal(part, body) {
  const dest = process.env.QBT_S4_EVIDENCE_DIR
  if (!dest) return
  mkdirSync(dest, { recursive: true })
  const text = String(body).endsWith('\n') ? String(body) : `${body}\n`
  writeFileSync(join(dest, `refusals-${part}.txt`), text)
  const chunks = ['runstage', 'check', 'continue', 'plan-reuse'].map((name) => {
    const path = join(dest, `refusals-${name}.txt`)
    return existsSync(path) ? readFileSync(path, 'utf8') : null
  })
  if (chunks.every(Boolean)) writeFileSync(join(dest, 'refusals.txt'), chunks.join(''))
}

function spawnStage(stage, runDir) {
  return spawnResilient(NODE, [CLI, stage, runDir], {
    encoding: 'utf8',
    timeout: NODE_TIMEOUT_MS,
  })
}

function captureStdio() {
  const logs = []
  const errors = []
  const log = console.log
  const err = console.error
  console.log = (...args) => { logs.push(args.join(' ')) }
  console.error = (...args) => { errors.push(args.join(' ')) }
  return {
    logs, errors,
    restore() { console.log = log; console.error = err },
  }
}

function stageLifecycles(runDir, stage) {
  const rows = readFileSync(join(runDir, 'trace.jsonl'), 'utf8').trim().split('\n').map(JSON.parse)
  return rows.filter((row) => row.kind === 'stage' && row.stage === stage)
}

function assertRefused(result, runDir, stage) {
  expect(result.status, String(result.stderr)).toBe(3)
  expect(String(result.stderr)).toMatch(/RUN_REFUSED \(source_invalidated\)/)
  const rows = stageLifecycles(runDir, stage)
  expect(rows.map((row) => row.lifecycle)).toEqual(['open', 'fail'])
  expect(rows.find((row) => row.lifecycle === 'fail')?.error).toContain('source_invalidated')
}

describe('runStage invalidated refusal', () => {
  it('runStage refuses every stage on an invalidated run with RUN_REFUSED (source_invalidated), exit 3, a failed trace bracket, no lifecycle start event and no state write, and does not refuse a migrated legacy-* run', { timeout: TWO_SPAWN_BUDGET_MS }, async () => {
    const tmp = mkdtempSync(join(tmpdir(), 'qbt-s4-dispatch-'))
    dirs.push(tmp)
    const runDir = join(tmp, 'BCIN-S4', 'runs', '20260916T100000Z-abcdef12')
    seedMarkerRun(runDir)
    const before = stateBytes(runDir)

    const init = spawnStage('init', runDir)
    const repro = spawnStage('repro_report', runDir)

    assertRefused(init, runDir, 'init')
    assertRefused(repro, runDir, 'repro_report')
    const after = stateBytes(runDir)
    expect(after.task.equals(before.task)).toBe(true)
    expect(after.run.equals(before.run)).toBe(true)
    expect(after.events.equals(before.events)).toBe(true)
    expect(String(after.events)).not.toMatch(/"kind":"start".*"stage":"repro_report"/)
    expect(existsSync(join(runDir, 'logs'))).toBe(false)
    expect(existsSync(join(runDir, 'objects_to_create'))).toBe(false)

    const refusedLine = String(init.stderr).split('\n').find((line) => line.includes('RUN_REFUSED (source_invalidated)'))
    recordS4Refusal('runstage', refusedLine)
    const previousExit = process.exitCode
    const io = captureStdio()
    await runInvalidateCli({ runDir, checkOnly: true })
    io.restore()
    recordS4Refusal('check', io.errors.find((line) => line.includes('RUN_REFUSED (source_invalidated)')))
    process.exitCode = previousExit
  })

  it('renamed minted run under runs/ is refused; migrated legacy-* proceeds to already completed', { timeout: TWO_SPAWN_BUDGET_MS }, () => {
    const tmp = mkdtempSync(join(tmpdir(), 'qbt-s4-dispatch-legacy-'))
    dirs.push(tmp)
    const featureRoot = join(tmp, 'BCIN-S4')
    const renamedDir = join(featureRoot, 'runs', 'strategy-test')
    const legacyDir = join(featureRoot, 'runs', 'legacy-BCIN-S4')
    seedCompletedRun(
      renamedDir,
      join(featureRoot, 'runs', '20260916T090000Z-b2889212', 'strategy-test', 'BCIN-S4'),
    )
    seedCompletedRun(legacyDir, 'output/strategy-test/runs/BCIN-S4')

    const renamed = spawnStage('init', renamedDir)
    const legacy = spawnStage('init', legacyDir)

    expect(renamed.status, String(renamed.stderr)).toBe(3)
    expect(String(renamed.stderr)).toMatch(/renamed_run_dir/)
    expect(legacy.status, String(legacy.stderr)).toBe(0)
    expect(String(legacy.stdout) + String(legacy.stderr)).toMatch(/already completed/)
    expect(String(legacy.stderr)).not.toMatch(/source_invalidated/)
  })
})
