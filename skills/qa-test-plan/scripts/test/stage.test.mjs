// skills/qa-test-plan/scripts/stage.mjs: the plan's stage-trace entry point. It passes the qa-test-plan
// step list to the shared lib/run-trace/cli/stage.mjs, so lib never imports the skill's list.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { NODE_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'
import { readEffort } from '../../../../lib/task-metrics/effortIo.mjs'
import { main } from '../stage.mjs'

const SKILL_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
let dir
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'qtp-stage-')) })
afterEach(() => { rmSync(dir, { recursive: true, force: true }) })

const spawn = (args) => spawnSync(process.execPath, ['scripts/stage.mjs', '--run-dir', dir, ...args], {
  cwd: SKILL_ROOT, env: { PATH: process.env.PATH, HOME: process.env.HOME }, encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
})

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
  const run = (args, deps = {}) => main(['--run-dir', dir, ...args], { now: T2, ...deps })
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
