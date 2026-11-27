// skills/qa-test-plan/scripts/stage.mjs: the plan's stage-trace entry point. It passes the qa-test-plan
// step list to the shared lib/run-trace/cli/stage.mjs, so lib never imports the skill's list.
// The feature folder lives under a temp main root (QA_SKILLS_MAIN_ROOT), so the owner-review write hook
// never reads or writes the real main root.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { NODE_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'
import { readEffort } from '../../../../lib/task-metrics/effortIo.mjs'
import { readTaskMetrics } from '../../../../lib/task-metrics/writeIo.mjs'
import { main } from '../stage.mjs'

const SKILL_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
let root
let dir
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'qtp-stage-'))
  dir = join(root, 'output', 'qa-test-plan', 'BCIN-1-formal')
  mkdirSync(dir, { recursive: true })
})
afterEach(() => { rmSync(root, { recursive: true, force: true }) })

const spawn = (args) => spawnSync(process.execPath, ['scripts/stage.mjs', '--run-dir', dir, ...args], {
  cwd: SKILL_ROOT, env: { PATH: process.env.PATH, HOME: root, QA_SKILLS_MAIN_ROOT: root, CLAUDE_PROJECTS_DIR: join(root, 'projects') },
  encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
})
const taskIds = () => readTaskMetrics(dir).map((r) => r.record.task_id)

describe('qa-test-plan stage.mjs', () => {
  it('writes a stage record for a plan step and exits 0', () => {
    const result = spawn(['--stage', 'model-run', '--open'])
    expect(result.status).toBe(0)
    const [record] = readFileSync(join(dir, 'trace.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l))
    expect(record).toMatchObject({ kind: 'stage', stage: 'model-run', lifecycle: 'open' })
  })

  it('closes owner-review with --decision approved: the close and the owner-decision step, exit 0', () => {
    expect(spawn(['--stage', 'owner-review', '--open']).status).toBe(0)
    const result = spawn(['--stage', 'owner-review', '--close', '--decision', 'approved'])
    expect(result.status).toBe(0)
    expect(result.stderr).toBe('')
    const records = readFileSync(join(dir, 'trace.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l))
    expect(records.slice(1)).toEqual([
      expect.objectContaining({ kind: 'stage', stage: 'owner-review', lifecycle: 'close', reason: null }),
      expect.objectContaining({ kind: 'step', stage: 'owner-review', name: 'owner-decision', status: 'ok', decision: 'approved', reason: null }),
    ])
    expect(readTaskMetrics(dir)).toEqual([expect.objectContaining({ errors: [], record: expect.objectContaining({ task_id: 'plan_round:BCIN-1-formal:r1', reference_verdict: 'approved' }) })])
  }, 2 * NODE_TIMEOUT_MS + 5000)

  it('refuses a step that is not a qa-test-plan step, with exit 2 and nothing written', () => {
    const result = spawn(['--stage', 'tests', '--open'])
    expect(result.status).toBe(2)
    expect(JSON.parse(result.stderr.trim()).error).toMatch(/stage must be one of sources\|draft/)
    expect(existsSync(join(dir, 'trace.jsonl'))).toBe(false)
  })
})

describe('qa-test-plan stage.mjs main: the owner-review effort entry', () => {
  const T1 = '2026-11-24T01:00:00.000Z'
  const T2 = '2026-11-24T01:20:00.000Z'
  const env = () => ({ QA_SKILLS_MAIN_ROOT: root, CLAUDE_PROJECTS_DIR: join(root, 'projects') })
  const run = (args, deps = {}) => main(['--run-dir', dir, ...args], { now: T2, env: env(), ...deps })
  const cycle = (minutes, deps) => {
    run(['--stage', 'owner-review', '--open'], { now: T1 })
    return run(['--stage', 'owner-review', '--close', '--minutes', String(minutes)], deps)
  }

  it('appends a plan-review entry per owner-review close with minutes, round r1 then r2', () => {
    expect(cycle(12)).toEqual({ code: 0, stdout: join(dir, 'trace.jsonl'), stderr: '' })
    expect(cycle(4).code).toBe(0)
    expect(readEffort(dir)).toEqual({
      entries: [
        { schema: 'qa-human-effort/v1', at: T2, skill: 'qa-test-plan', activity: 'plan-review', minutes: 12, round: 'r1', note: null },
        { schema: 'qa-human-effort/v1', at: T2, skill: 'qa-test-plan', activity: 'plan-review', minutes: 4, round: 'r2', note: null },
      ],
      errors: [],
    })
  })

  it('writes no effort entry for a close without minutes or for another stage', () => {
    run(['--stage', 'owner-review', '--open'])
    expect(run(['--stage', 'owner-review', '--close']).code).toBe(0)
    expect(run(['--stage', 'draft', '--close']).code).toBe(0)
    expect(readEffort(dir).entries).toEqual([])
  })

  it('still exits 0 with one JSON warning line when the effort write fails', () => {
    const appendEffort = () => { throw new Error('disk full') }
    const result = cycle(7, { appendEffort })
    expect(result.code).toBe(0)
    expect(result.stdout).toBe(join(dir, 'trace.jsonl'))
    expect(result.stderr.split('\n')).toHaveLength(1)
    expect(JSON.parse(result.stderr).warning).toMatch(/disk full/)
  })

  it('warns, exit 0, when the minutes are beyond what the effort log accepts', () => {
    const result = cycle(2000)
    expect(result.code).toBe(0)
    expect(JSON.parse(result.stderr).warning).toMatch(/minutes/)
    expect(readEffort(dir).entries).toEqual([])
  })

  it('accepts the pbt stage', () => {
    expect(run(['--stage', 'pbt', '--open'], { now: T1 }).code).toBe(0)
    expect(run(['--stage', 'pbt', '--close']).code).toBe(0)
    const records = readFileSync(join(dir, 'trace.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l))
    expect(records.map((r) => [r.stage, r.lifecycle])).toEqual([['pbt', 'open'], ['pbt', 'close']])
  })

  it('passes --decision and --reason on owner-review through, and still records the effort', () => {
    run(['--stage', 'owner-review', '--open'], { now: T1 })
    const result = run(['--stage', 'owner-review', '--close', '--minutes', '6', '--decision', 'rejected', '--reason', 'wrong feature'])
    expect(result).toEqual({ code: 0, stdout: join(dir, 'trace.jsonl'), stderr: '' })
    const records = readFileSync(join(dir, 'trace.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l))
    expect(records[2]).toMatchObject({ name: 'owner-decision', decision: 'rejected', reason: 'wrong feature' })
    expect(readEffort(dir).entries).toEqual([expect.objectContaining({ minutes: 6, round: 'r1' })])
  })

  it('writes no effort entry when the shared CLI refuses the decision', () => {
    const result = run(['--stage', 'owner-review', '--close', '--minutes', '6', '--decision', 'rejected'])
    expect(result.code).toBe(2)
    expect(readEffort(dir).entries).toEqual([])
  })

  it('refuses --decision on a stage other than owner-review, before any write', () => {
    const result = run(['--stage', 'draft', '--close', '--decision', 'approved'])
    expect(result.code).toBe(2)
    expect(JSON.parse(result.stderr).error).toMatch(/--decision goes with --stage owner-review only/)
    expect(existsSync(join(dir, 'trace.jsonl'))).toBe(false)
  })
})

describe('qa-test-plan stage.mjs main: the plan_round write hook on an owner-review close', () => {
  const T1 = '2026-11-24T01:00:00.000Z'
  const T2 = '2026-11-24T01:20:00.000Z'
  const env = () => ({ QA_SKILLS_MAIN_ROOT: root, CLAUDE_PROJECTS_DIR: join(root, 'projects') })
  const run = (args, deps = {}) => main(['--run-dir', dir, ...args], { now: T2, env: env(), ...deps })
  const open = () => run(['--stage', 'owner-review', '--open'], { now: T1 })

  it('writes the just-closed round, r1 then r2, with no warning', () => {
    open()
    expect(run(['--stage', 'owner-review', '--close'])).toEqual({ code: 0, stdout: join(dir, 'trace.jsonl'), stderr: '' })
    expect(taskIds()).toEqual(['plan_round:BCIN-1-formal:r1'])
    open()
    expect(run(['--stage', 'owner-review', '--close']).stderr).toBe('')
    expect(taskIds().sort()).toEqual(['plan_round:BCIN-1-formal:r1', 'plan_round:BCIN-1-formal:r2'])
  })

  it('writes the record after the effort entry, so it carries the reported minutes', () => {
    open()
    expect(run(['--stage', 'owner-review', '--close', '--minutes', '12']).stderr).toBe('')
    const [one] = readTaskMetrics(dir)
    expect(one.record).toMatchObject({ human_intervention_minutes: 12 })
    expect(one.record.context.owner_minutes_reported).toBe(1)
  })

  it('passes the just-closed round number and the env to the writer', () => {
    const calls = []
    const writePlanMetrics = (args) => { calls.push(args); return { written: [], warnings: [] } }
    open()
    run(['--stage', 'owner-review', '--close'], { writePlanMetrics })
    open()
    run(['--stage', 'owner-review', '--close'], { writePlanMetrics })
    expect(calls.map((c) => [c.featureDir, c.round, c.env.QA_SKILLS_MAIN_ROOT])).toEqual([[dir, 1, root], [dir, 2, root]])
  })

  it('a failing writer is one warning line and exit 0', () => {
    const writePlanMetrics = () => { throw new Error('disk full') }
    open()
    const result = run(['--stage', 'owner-review', '--close'], { writePlanMetrics })
    expect(result.code).toBe(0)
    expect(result.stdout).toBe(join(dir, 'trace.jsonl'))
    expect(result.stderr.split('\n')).toHaveLength(1)
    expect(JSON.parse(result.stderr).warning).toMatch(/plan_round record.*disk full/)
  })

  it('writer warnings and a refused folder become warning lines, exit 0', () => {
    open()
    const warned = run(['--stage', 'owner-review', '--close'], { writePlanMetrics: () => ({ written: [], warnings: ['a', 'b'] }) })
    expect(warned.code).toBe(0)
    expect(warned.stderr.split('\n').map((l) => JSON.parse(l).warning)).toEqual(['a', 'b'])
    open()
    const refused = run(['--stage', 'owner-review', '--close'], { writePlanMetrics: () => ({ error: 'not a plan folder' }) })
    expect(refused.code).toBe(0)
    expect(JSON.parse(refused.stderr).warning).toMatch(/not a plan folder/)
  })

  it('warns, exit 0, when the folder is not under the main root', () => {
    open()
    const result = run(['--stage', 'owner-review', '--close'], { env: { QA_SKILLS_MAIN_ROOT: join(root, 'other') } })
    expect(result.code).toBe(0)
    expect(JSON.parse(result.stderr).warning).toMatch(/output\/qa-test-plan/)
    expect(readTaskMetrics(dir)).toEqual([])
  })

  it('writes the just-closed round on an owner-review --fail, decision failed, no warning', () => {
    open()
    expect(run(['--stage', 'owner-review', '--fail'])).toEqual({ code: 0, stdout: join(dir, 'trace.jsonl'), stderr: '' })
    expect(readTaskMetrics(dir)).toEqual([expect.objectContaining({
      errors: [], record: expect.objectContaining({ task_id: 'plan_round:BCIN-1-formal:r1', reference_verdict: 'failed' }),
    })])
  })

  it('writes the just-closed round on an owner-review --skip, decision skipped, round r2 after a close', () => {
    open()
    run(['--stage', 'owner-review', '--close', '--decision', 'changes-requested'])
    run(['--stage', 'owner-review', '--open'], { now: '2026-11-24T01:30:00.000Z' })
    expect(run(['--stage', 'owner-review', '--skip'], { now: '2026-11-24T01:40:00.000Z' }).stderr).toBe('')
    const verdicts = Object.fromEntries(readTaskMetrics(dir).map(({ record }) => [record.task_id, record.reference_verdict]))
    expect(verdicts).toEqual({ 'plan_round:BCIN-1-formal:r1': 'changes-requested', 'plan_round:BCIN-1-formal:r2': 'skipped' })
  })

  it('a failing writer on --fail / --skip is one warning line and exit 0', () => {
    const writePlanMetrics = () => { throw new Error('disk full') }
    for (const flag of ['--fail', '--skip']) {
      open()
      const result = run(['--stage', 'owner-review', flag], { writePlanMetrics })
      expect(result.code).toBe(0)
      expect(JSON.parse(result.stderr).warning).toMatch(/plan_round record.*disk full/)
    }
  })

  it('refuses --minutes with --fail like the shared CLI, writing no effort entry and no record', () => {
    const calls = []
    const writePlanMetrics = (args) => { calls.push(args); return { written: [], warnings: [] } }
    open()
    const result = run(['--stage', 'owner-review', '--fail', '--minutes', '5'], { writePlanMetrics })
    expect(result.code).toBe(2)
    expect(JSON.parse(result.stderr).error).toMatch(/--minutes goes with --close only/)
    expect(calls).toEqual([])
    expect(readEffort(dir).entries).toEqual([])
  })

  it('does not run for another stage, an open, or a refused close', () => {
    const calls = []
    const writePlanMetrics = (args) => { calls.push(args); return { written: [], warnings: [] } }
    run(['--stage', 'draft', '--open'], { writePlanMetrics, now: T1 })
    run(['--stage', 'draft', '--close'], { writePlanMetrics })
    run(['--stage', 'draft', '--fail'], { writePlanMetrics })
    run(['--stage', 'draft', '--skip'], { writePlanMetrics })
    open()
    run(['--stage', 'owner-review', '--open'], { writePlanMetrics })
    expect(run(['--stage', 'owner-review', '--close', '--decision', 'rejected'], { writePlanMetrics }).code).toBe(2)
    expect(calls).toEqual([])
  })
})
