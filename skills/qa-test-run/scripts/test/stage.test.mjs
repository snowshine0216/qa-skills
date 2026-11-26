// skills/qa-test-run/scripts/stage.mjs: the run's stage-trace entry point. It passes the qa-test-run
// stage list (owner-wait) to the shared lib/run-trace/cli/stage.mjs, so lib never imports the skill's list.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { NODE_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'
import { main } from '../stage.mjs'

const SKILL_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
let dir
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'qtr-stage-')) })
afterEach(() => { rmSync(dir, { recursive: true, force: true }) })

const traceLines = () => readFileSync(join(dir, 'trace.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l))

describe('qa-test-run stage.mjs main', () => {
  it('refuses a stage that is not a qa-test-run stage, with exit 2 and nothing written', () => {
    const result = main(['--run-dir', dir, '--stage', 'owner-review', '--open'])
    expect(result.code).toBe(2)
    expect(JSON.parse(result.stderr).error).toBe('stage must be one of owner-wait')
    expect(existsSync(join(dir, 'trace.jsonl'))).toBe(false)
  })

  it('writes an open line, then a close line, for one owner stop', () => {
    const opened = main(['--run-dir', dir, '--stage', 'owner-wait', '--open'], { now: '2026-11-26T10:00:00.000Z' })
    const closed = main(['--run-dir', dir, '--stage', 'owner-wait', '--close'], { now: '2026-11-26T10:05:00.000Z' })
    expect([opened.code, closed.code]).toEqual([0, 0])
    const lines = traceLines()
    expect(lines).toHaveLength(2)
    expect(lines[0]).toMatchObject({ kind: 'stage', stage: 'owner-wait', lifecycle: 'open', ts: '2026-11-26T10:00:00.000Z' })
    expect(lines[1]).toMatchObject({ kind: 'stage', stage: 'owner-wait', lifecycle: 'close', ts: '2026-11-26T10:05:00.000Z' })
  })
})

describe('qa-test-run stage.mjs subprocess', () => {
  const spawn = (args) => spawnSync(process.execPath, ['scripts/stage.mjs', '--run-dir', dir, ...args], {
    cwd: SKILL_ROOT, env: { PATH: process.env.PATH, HOME: process.env.HOME }, encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
  })

  it('opens an owner wait through the main guard and exits 0', { timeout: 2 * NODE_TIMEOUT_MS + 5000 }, () => {
    const result = spawn(['--stage', 'owner-wait', '--open'])
    expect(result.status).toBe(0)
    expect(result.stdout.trim()).toBe(join(dir, 'trace.jsonl'))
    expect(traceLines()[0]).toMatchObject({ kind: 'stage', stage: 'owner-wait', lifecycle: 'open' })
  })

  it('exits 2 with one JSON line for an unknown stage', { timeout: 2 * NODE_TIMEOUT_MS + 5000 }, () => {
    const result = spawn(['--stage', 'tests', '--open'])
    expect(result.status).toBe(2)
    expect(JSON.parse(result.stderr.trim()).error).toBe('stage must be one of owner-wait')
    expect(existsSync(join(dir, 'trace.jsonl'))).toBe(false)
  })
})
