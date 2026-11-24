// skills/qa-test-plan/scripts/stage.mjs: the plan's stage-trace entry point. It passes the qa-test-plan
// step list to the shared lib/run-trace/cli/stage.mjs, so lib never imports the skill's list.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { NODE_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'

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

  it('refuses a step that is not a qa-test-plan step, with exit 2 and nothing written', () => {
    const result = spawn(['--stage', 'tests', '--open'])
    expect(result.status).toBe(2)
    expect(JSON.parse(result.stderr.trim()).error).toMatch(/stage must be one of sources\|draft/)
    expect(existsSync(join(dir, 'trace.jsonl'))).toBe(false)
  })
})
