// ADR 0055: `run.sh local-run --mode approved-draft`: three headless runs of the plan's TCs on the committed
// candidate (stop at the first red), each log under work/, the verdict in work/local_runs.json. A fake WDIO
// runner (QA_WDIO_FIX_RUNNER) stands in for npm; nothing real runs.
import { execFileSync } from 'node:child_process'
import { chmodSync, existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { SMALL_BINARY_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { SPEC, approvedDraftFixture, runFix, write } from '../validation/fixture.mjs'

const cleanup = []
const RUNNER = `#!/bin/bash
echo "$(pwd -P)|$HEADLESS|$*" >> "$FAKE_LOG"
n=$(wc -l < "$FAKE_LOG" | tr -d ' ')
if [ "\${FAKE_RED_AT:-0}" = "$n" ]; then echo "👉❌ [TC_FIX_01] fails"; exit 1; fi
echo "👉✅ [TC_FIX_01] passes"
`

const committed = () => {
  const input = approvedDraftFixture()
  const tmp = mkdtempSync(join(tmpdir(), 'fix-local-run-'))
  cleanup.push(input.worktree, input.runDir, tmp)
  execFileSync('git', ['commit', '-qam', 'candidate'], { cwd: input.worktree, timeout: SMALL_BINARY_TIMEOUT_MS })
  const runner = join(tmp, 'wdio-runner')
  writeFileSync(runner, RUNNER)
  chmodSync(runner, 0o755)
  return { ...input, runner, fakeLog: join(tmp, 'calls.log') }
}

const localRun = (input, env = {}, extra = []) => runFix(input, [
  'local-run', '--mode', 'approved-draft', '--run-dir', input.runDir, '--worktree', input.worktree,
  '--base-url', 'https://env.example/MicroStrategyLibrary/', '--tester', 'tester_auto', ...extra,
], { env: { ...process.env, QA_WDIO_FIX_RUNNER: input.runner, FAKE_LOG: input.fakeLog, ...env } })

const calls = (input) => (existsSync(input.fakeLog) ? readFileSync(input.fakeLog, 'utf8').trim().split('\n') : [])
const saved = (input) => JSON.parse(readFileSync(join(input.runDir, 'work', 'local_runs.json'), 'utf8'))
const head = (input) => execFileSync('git', ['rev-parse', 'HEAD'], { cwd: input.worktree, encoding: 'utf8', timeout: SMALL_BINARY_TIMEOUT_MS }).trim()

afterEach(() => {
  for (const path of cleanup.splice(0)) rmSync(path, { recursive: true, force: true })
})

describe('run.sh local-run --mode approved-draft', () => {
  it('three green runs of the candidate → exit 0, the runner called headless from tests/wdio with the TCs', () => {
    const input = committed()
    const result = localRun(input)
    expect(result.status, result.stderr || result.stdout).toBe(0)
    expect(JSON.parse(result.stdout)).toMatchObject({ ok: true, status: 'green', candidateRevision: head(input) })
    expect(calls(input)).toHaveLength(3)
    expect(calls(input)[0]).toBe(`${join(realpathSync(input.worktree), 'tests', 'wdio')}|1|run regression -- --baseUrl=https://env.example/MicroStrategyLibrary/ --params.credentials.username=tester_auto --params.credentials.password= --tcList=TC_FIX_01`)
    const runs = saved(input)
    expect(runs).toMatchObject({ candidateRevision: head(input), green: true, runs: [{ n: 1, green: true }, { n: 2, green: true }, { n: 3, green: true }] })
    expect(readFileSync(join(input.runDir, runs.runs[0].log), 'utf8')).toMatch(/👉✅ \[TC_FIX_01\]/)
  })

  it('a red run stops the batch: exit 3, the red run and its log recorded', () => {
    const input = committed()
    const result = localRun(input, { FAKE_RED_AT: '2' })
    expect(result.status).toBe(3)
    expect(calls(input)).toHaveLength(2)
    expect(saved(input)).toMatchObject({ green: false, runs: [{ n: 1, green: true }, { n: 2, green: false, exitCode: 1, reason: expect.stringMatching(/WDIO exited 1/), log: 'work/local-run-2.log' }] })
  })

  it('refuses an uncommitted worktree: the runs must be of the committed candidate', () => {
    const input = committed()
    write(input.worktree, SPEC, 'editor.existingMethod(); editor.other()\n')
    const result = localRun(input)
    expect(result.status).toBe(3)
    expect(JSON.parse(result.stdout)).toMatchObject({ ok: false, status: 'refused', reason: expect.stringMatching(/uncommitted/) })
    expect(calls(input)).toHaveLength(0)
  })

  it('refuses a base URL that is not http(s) (usage, exit 1)', () => {
    const input = committed()
    const result = runFix(input, ['local-run', '--mode', 'approved-draft', '--run-dir', input.runDir, '--worktree', input.worktree, '--base-url', 'file:///etc', '--tester', 'x'],
      { env: { ...process.env, QA_WDIO_FIX_RUNNER: input.runner, FAKE_LOG: input.fakeLog } })
    expect(result.status).toBe(1)
    expect(calls(input)).toHaveLength(0)
  })
})
