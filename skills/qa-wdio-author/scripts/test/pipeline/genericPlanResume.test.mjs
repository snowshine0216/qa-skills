import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { runSkill } from '../../lib/pipeline/runDriver.mjs'

const CLI = fileURLToPath(new URL('../../run.mjs', import.meta.url))
describe('generic plan CLI and input-only v3 recovery', () => {
  let root, env
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'wdio-generic-resume-'))
    env = { ...process.env, QA_SKILLS_MAIN_ROOT: root }
  })
  afterEach(() => { rmSync(root, { recursive: true, force: true }) })
  const json = path => JSON.parse(readFileSync(path, 'utf8'))
  const invoke = args => spawnSync(process.execPath, [CLI, ...args], { env, encoding: 'utf8', timeout: NODE_TIMEOUT_MS })

  it('replays an arbitrary plan through real CLI planning dispatch and keeps its frozen v2 source on resume', { timeout: NODE_TIMEOUT_MS * 2 + 5000 }, () => {
    const path = join(root, 'test-plan.md')
    writeFileSync(path, 'BCIN-9416_01\n1. Open the report.\nExpected: saved data.\n')
    const first = invoke(['FEAT-1', '--qa-plan', path, '--automation-user', 'eligible'])
    expect(first.status, first.stderr).toBe(0)
    expect(first.stdout).toContain('SPAWN_MANIFEST:')
    const manifest = first.stdout.match(/SPAWN_MANIFEST: (.+)/)[1].trim()
    const runDir = resolve(manifest, '..')
    const run = json(join(runDir, 'run.json'))
    expect(run.contract_schema_version).toBe('wdio-author-contract/v2')
    expect(run.plan_input).toEqual(json(join(runDir, 'task.json')).plan_input)
    unlinkSync(path)
    const second = invoke(['FEAT-1', '--resume'])
    expect(second.status, second.stderr).toBe(0)
    expect(second.stdout).toContain(manifest)
    expect(json(join(runDir, 'run.json')).plan_input).toEqual(run.plan_input)
    const prompt = json(manifest).requests[0].dispatch.args.task
    expect(prompt).toContain(run.plan_input.text_path)
    expect(prompt).toContain('whole plan')
    expect(existsSync(join(runDir, 'ledger', 'automation_contract.json'))).toBe(false)
  })

  it('recovers an existing input-halted v3 run without touching reviewed draft files', async () => {
    const first = await runSkill({ argv: ['FEAT-1'], env })
    const runPath = join(first.runDir, 'run.json')
    writeFileSync(runPath, JSON.stringify({ ...json(runPath), contract_schema_version: 'wdio-author-contract/v3' }))
    const path = join(root, 'reviewed-plan.md')
    writeFileSync(path, 'Explicit eleven cases remain the requested sources.\n')
    const reviewed = join(first.runDir, 'reviewed-draft.md')
    writeFileSync(reviewed, 'unchanged reviewed source')
    const result = invoke(['FEAT-1', '--resume', '--qa-plan', path, '--automation-user', 'eligible'])
    expect(result.status, result.stderr).toBe(0)
    expect(result.stdout).toContain('SPAWN_MANIFEST:')
    expect(json(runPath).contract_schema_version).toBe('wdio-author-contract/v2')
    expect(readFileSync(reviewed, 'utf8')).toBe('unchanged reviewed source')
  })
})
