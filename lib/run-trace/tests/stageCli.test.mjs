// lib/run-trace/cli/stage.mjs (SPEC-plan-stage-trace §1, §5): one stage record per call into
// <run-dir>/trace.jsonl, on a real temp run dir. Bad arguments are one JSON line on stderr, exit 2.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { main } from '../cli/stage.mjs'
import { stepsFromTrace } from '../usage/traceSteps.mjs'
import { appendTraceSync } from '../writer.mjs'
import { NODE_TIMEOUT_MS } from '../../../test-support/childTimeouts.mjs'

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')
const T1 = '2026-11-24T01:00:00.000Z'
const T2 = '2026-11-24T01:20:00.000Z'

let dir
const tracePath = () => join(dir, 'trace.jsonl')
const records = () => readFileSync(tracePath(), 'utf8').trim().split('\n').map((line) => JSON.parse(line))
const run = (args, now = T1) => main(['--run-dir', dir, ...args], { now })
const errorOf = (result) => {
  expect(result.stderr.split('\n')).toHaveLength(1)
  return JSON.parse(result.stderr).error
}

beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'stage-cli-')) })
afterEach(() => { rmSync(dir, { recursive: true, force: true }) })

describe('stage.mjs main', () => {
  it('appends an open and a close record that pair into one step window', () => {
    expect(run(['--stage', 'draft', '--open'], T1)).toEqual({ code: 0, stdout: tracePath(), stderr: '' })
    expect(run(['--stage', 'draft', '--close'], T2).code).toBe(0)
    expect(records()).toEqual([
      { schema_version: 1, kind: 'stage', ts: T1, run_id: basename(dir), stage: 'draft', attempt: 1, lifecycle: 'open', reason: null, error: null },
      { schema_version: 1, kind: 'stage', ts: T2, run_id: basename(dir), stage: 'draft', attempt: 1, lifecycle: 'close', reason: null, error: null },
    ])
    expect(stepsFromTrace(records())).toEqual([{ name: 'draft', openedAt: T1, closedAt: T2, status: 'ok' }])
  })

  it('records fail and skip lifecycles', () => {
    run(['--stage', 'model-run', '--open'])
    run(['--stage', 'model-run', '--fail'])
    run(['--stage', 'questions', '--skip'])
    expect(records().map((r) => [r.stage, r.lifecycle])).toEqual([['model-run', 'open'], ['model-run', 'fail'], ['questions', 'skip']])
  })

  it('stores the owner minutes on the close record', () => {
    run(['--stage', 'owner-review', '--open'], T1)
    expect(run(['--stage', 'owner-review', '--close', '--minutes', '12'], T2).code).toBe(0)
    expect(records()[1]).toMatchObject({ lifecycle: 'close', reason: 'owner-minutes:12' })
  })

  it.each([
    [['--stage', 'owner-review', '--open', '--minutes', '5'], /minutes/],
    [['--stage', 'owner-review', '--close', '--minutes', '-1'], /minutes/],
    [['--stage', 'owner-review', '--close', '--minutes', 'soon'], /minutes/],
    [['--stage', 'Not A Stage', '--open'], /stage/],
    [['--open'], /stage/],
    [['--stage', 'draft'], /one of/],
    [['--stage', 'draft', '--open', '--close'], /one of/],
    [['--stage', 'draft', '--open', '--attempt', '2'], /invalid arguments/],
  ])('refuses %j with exit 2 and writes nothing', (args, message) => {
    const result = run(args)
    expect(result.code).toBe(2)
    expect(result.stdout).toBe('')
    expect(errorOf(result)).toMatch(message)
    expect(existsSync(tracePath())).toBe(false)
  })

  it('takes any lower-case step name by default, and only the caller\'s steps when it passes a list', () => {
    expect(run(['--stage', 'tests', '--open']).code).toBe(0)
    const limited = main(['--run-dir', dir, '--stage', 'tests', '--close'], { now: T2, stages: ['draft'] })
    expect(limited.code).toBe(2)
    expect(errorOf(limited)).toMatch(/stage must be one of draft/)
    expect(records()).toHaveLength(1)
  })

  it('refuses a trace file that is a symlink, as the stamp does', () => {
    const target = join(dir, 'elsewhere.jsonl')
    writeFileSync(target, '')
    symlinkSync(target, tracePath())
    const result = run(['--stage', 'draft', '--open'])
    expect(result.code).toBe(2)
    expect(errorOf(result)).toMatch(/symlink/)
    expect(readFileSync(target, 'utf8')).toBe('')
  })

  it('a symlink planted after the lstat check (TOCTOU) is still not written through', () => {
    const target = join(dir, 'elsewhere.jsonl')
    writeFileSync(target, '')
    const racing = (runDir, record, options) => {
      symlinkSync(target, tracePath())
      return appendTraceSync(runDir, record, options)
    }
    const result = main(['--run-dir', dir, '--stage', 'draft', '--open'], { now: T1, appendTraceSync: racing })
    expect(result.code).toBe(2)
    expect(readFileSync(target, 'utf8')).toBe('')
  })

  it('refuses a run dir that does not exist', () => {
    const result = main(['--run-dir', join(dir, 'missing'), '--stage', 'draft', '--open'], { now: T1 })
    expect(result.code).toBe(2)
    expect(errorOf(result)).toMatch(/run-dir/)
  })

  it('reports a failed write as exit 2 without a path or stack', () => {
    mkdirSync(tracePath())
    const result = run(['--stage', 'draft', '--open'])
    expect(result.code).toBe(2)
    expect(errorOf(result)).toBe('could not write the trace')
  })
})

describe('stage.mjs --decision and --reason', () => {
  const close = (extra) => run(['--stage', 'owner-review', '--close', ...extra], T2)

  it('writes the close record unchanged, then one owner-decision step record', () => {
    run(['--stage', 'owner-review', '--open'], T1)
    const result = close(['--minutes', '12', '--decision', 'changes-requested', '--reason', '  tighten AC-3  '])
    expect(result).toEqual({ code: 0, stdout: tracePath(), stderr: '' })
    const [, closeRecord, decisionRecord] = records()
    expect(closeRecord).toEqual({
      schema_version: 1, kind: 'stage', ts: T2, run_id: basename(dir), stage: 'owner-review', attempt: 1,
      lifecycle: 'close', reason: 'owner-minutes:12', error: null,
    })
    expect(decisionRecord).toEqual({
      schema_version: 1, kind: 'step', ts: T2, run_id: basename(dir), stage: 'owner-review', attempt: 1,
      name: 'owner-decision', status: 'ok', reason: 'tighten AC-3', duration_ms: null, decision: 'changes-requested',
    })
    expect(stepsFromTrace(records())).toEqual([{ name: 'owner-review', openedAt: T1, closedAt: T2, status: 'ok' }])
  })

  it('stores a null reason when none is given, and a null close reason without minutes', () => {
    expect(close(['--decision', 'approved']).code).toBe(0)
    expect(records()).toEqual([
      expect.objectContaining({ kind: 'stage', lifecycle: 'close', reason: null }),
      expect.objectContaining({ kind: 'step', name: 'owner-decision', status: 'ok', reason: null, decision: 'approved' }),
    ])
  })

  it('accepts rejected with a reason', () => {
    expect(close(['--decision', 'rejected', '--reason', 'wrong feature']).code).toBe(0)
    expect(records()[1]).toMatchObject({ decision: 'rejected', reason: 'wrong feature' })
  })

  it.each([
    [['--stage', 'owner-review', '--open', '--decision', 'approved'], /--decision goes with --close only/],
    [['--stage', 'owner-review', '--fail', '--decision', 'approved'], /--decision goes with --close only/],
    [['--stage', 'owner-review', '--close', '--reason', 'why'], /--reason goes with --decision only/],
    [['--stage', 'owner-review', '--close', '--decision', 'rejected'], /rejected needs --reason/],
    [['--stage', 'owner-review', '--close', '--decision', 'maybe'], /decision must be one of approved\|changes-requested\|rejected/],
    [['--stage', 'owner-review', '--close', '--decision', 'approved', '--reason', '   '], /reason must be non-empty/],
    [['--stage', 'owner-review', '--close', '--decision', 'approved', '--reason', 'x'.repeat(301)], /at most 300/],
    [['--stage', 'owner-review', '--close', '--decision', 'rejected', '--reason', 'password=hunter2secret'], /secret/],
  ])('refuses %j with exit 2 and writes nothing', (args, message) => {
    const result = run(args)
    expect(result.code).toBe(2)
    expect(result.stdout).toBe('')
    expect(errorOf(result)).toMatch(message)
    expect(existsSync(tracePath())).toBe(false)
  })

  it('does not write the decision line when the close line fails', () => {
    const calls = []
    const failing = (runDir, record) => { calls.push(record.kind); return { written: false, errors: ['x'] } }
    const result = main(['--run-dir', dir, '--stage', 'owner-review', '--close', '--decision', 'approved'], { now: T1, appendTraceSync: failing })
    expect(result.code).toBe(2)
    expect(errorOf(result)).toBe('could not write the trace')
    expect(calls).toEqual(['stage'])
  })

  it('exits 2 when the decision line fails after the close was written', () => {
    const second = (runDir, record, options) => (record.kind === 'step' ? { written: false, errors: ['x'] } : appendTraceSync(runDir, record, options))
    const result = main(['--run-dir', dir, '--stage', 'owner-review', '--close', '--decision', 'approved'], { now: T1, appendTraceSync: second })
    expect(result.code).toBe(2)
    expect(errorOf(result)).toBe('could not write the owner decision to the trace')
    expect(records()).toEqual([expect.objectContaining({ kind: 'stage', lifecycle: 'close' })])
  })
})

describe('stage.mjs through the main guard', () => {
  const spawn = (args) => spawnSync(process.execPath, ['lib/run-trace/cli/stage.mjs', '--run-dir', dir, ...args], {
    cwd: repoRoot, env: { PATH: process.env.PATH, HOME: process.env.HOME }, encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
  })

  it('writes the open record and exits 0', () => {
    const result = spawn(['--stage', 'sources', '--open'])
    expect(result.status).toBe(0)
    expect(result.stdout.trim()).toBe(tracePath())
    expect(records()).toEqual([expect.objectContaining({ kind: 'stage', stage: 'sources', lifecycle: 'open' })])
  })

  it('exits 2 with one JSON line on a stage name that is not a lower-case slug', () => {
    const result = spawn(['--stage', 'Not A Stage', '--open'])
    expect(result.status).toBe(2)
    expect(JSON.parse(result.stderr.trim()).error).toMatch(/stage/)
    expect(existsSync(tracePath())).toBe(false)
  })
})
