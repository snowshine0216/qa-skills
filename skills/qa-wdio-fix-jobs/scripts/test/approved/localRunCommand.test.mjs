// ADR 0055 / security audit D: `run.sh local-run --mode approved-draft --case <caseId>` (run by the scheduler, never
// the agent): the base URL and tester from the case's redacted console; three headless runs of the committed
// candidate; refused unless the script-written candidate.json is the HEAD, the node_modules copy matches its hash
// and the worktree's .git file is the one the worktree verb recorded; the runner gets a scrubbed environment
// (no tokens, no SSH agent, a temporary HOME). A fake runner (QA_WDIO_FIX_RUNNER, a test seam) stands in for npm.
import { execFileSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { SMALL_BINARY_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { runBatch } from '../../lib/approved/localRunCommand.mjs'
import { createAreviewFixture, git, readJson, runApproved, writeAgentWork } from './areviewFixture.mjs'

const BUDGET_MS = 60000
const roots = []
const RUNNER = `#!/bin/bash
echo "$(pwd -P)|$*" >> "$FAKE_LOG"
env > "$FAKE_ENV"
( cd "$TMPDIR" && find chromedriver -type f 2>/dev/null | sort > "$FAKE_STAGED" )
( echo x > "$FAKE_OUTSIDE" ) 2>/dev/null && echo wrote >> "$FAKE_PROBE" || echo write-denied >> "$FAKE_PROBE"
n=$(wc -l < "$FAKE_LOG" | tr -d ' ')
if [ "\${FAKE_RED_AT:-0}" = "$n" ]; then echo "👉❌ [TC_FIX_01] fails"; exit 1; fi
echo "👉✅ [TC_FIX_01] passes"
`
const CHROME_BUILD = '999.0.0.1'
const FOLDER = process.arch === 'arm64' ? 'mac-arm64' : 'mac-x64'
const CACHE = process.arch === 'arm64' ? 'mac_arm' : 'mac'
const SECRETS = { GH_TOKEN: 'gh-secret-value-123', GITHUB_TOKEN: 'gh-secret-value-456', JIRA_API_TOKEN: 'jira-secret-789', SSH_AUTH_SOCK: '/tmp/agent.sock', AWS_SECRET_ACCESS_KEY: 'aws-secret' }

const ready = () => {
  const f = createAreviewFixture()
  roots.push(f.root)
  runApproved(f, 'worktree')
  writeAgentWork(f)
  runApproved(f, 'candidate')
  const runner = join(f.root, 'wdio-runner')
  writeFileSync(runner, RUNNER)
  chmodSync(runner, 0o755)
  // The system Chrome (a fake of a known build) and the Chrome for Testing download base (test seams): no network.
  const chrome = join(f.root, 'fake-chrome')
  writeFileSync(chrome, `#!/bin/sh\necho "Google Chrome ${CHROME_BUILD} "\n`)
  chmodSync(chrome, 0o755)
  // The sandbox lets the runner write only in the worktree and its temp dir (never the evidence folder: Checkpoint F).
  const work = join(f.worktree, 'tests', 'wdio')
  return { ...f, seams: { QA_WDIO_FIX_RUNNER: runner, FAKE_LOG: join(work, 'calls.log'), FAKE_ENV: join(work, 'runner.env'), FAKE_PROBE: join(work, 'probe.log'), FAKE_OUTSIDE: join(f.root, 'outside.txt'), FAKE_STAGED: join(work, 'staged.log'), QA_WDIO_FIX_CHROME: chrome, QA_WDIO_FIX_CFT_BASE_URL: `file://${join(f.root, 'cft')}`, ...SECRETS } }
}
// A Chrome for Testing chromedriver zip of CHROME_BUILD under the fixture's file:// download base.
const publishDriverZip = (f) => {
  const src = join(f.root, 'cft-src', `chromedriver-${FOLDER}`)
  mkdirSync(src, { recursive: true })
  writeFileSync(join(src, 'chromedriver'), '#!/bin/sh\necho driver\n')
  chmodSync(join(src, 'chromedriver'), 0o755)
  mkdirSync(join(f.root, 'cft', CHROME_BUILD, FOLDER), { recursive: true })
  execFileSync('/usr/bin/ditto', ['-c', '-k', '--keepParent', src, join(f.root, 'cft', CHROME_BUILD, FOLDER, `chromedriver-${FOLDER}.zip`)], { timeout: SMALL_BINARY_TIMEOUT_MS })
}
const localRun = (f, env = {}) => runApproved(f, 'local-run', [], { ...f.seams, ...env })
const calls = (f) => (existsSync(f.seams.FAKE_LOG) ? readFileSync(f.seams.FAKE_LOG, 'utf8').trim().split('\n') : [])
const body = (result) => JSON.parse(result.stdout)

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

describe('run.sh local-run --mode approved-draft --case', () => {
  it('owner option A: the runner runs under sandbox-exec: a write outside the worktree / temp is denied; the profile is saved', () => {
    const f = ready()
    expect(localRun(f).status).toBe(0)
    expect(readFileSync(f.seams.FAKE_PROBE, 'utf8').trim().split('\n')).toEqual(['write-denied', 'write-denied', 'write-denied'])
    expect(existsSync(f.seams.FAKE_OUTSIDE)).toBe(false)
    expect(readFileSync(join(f.fixDir, 'work', 'sandbox.sb'), 'utf8')).toMatch(/^\(version 1\)\n[\s\S]*\(deny file-write\*\)/)
    expect(readJson(join(f.fixDir, 'work', 'egress.json'))).toMatchObject({ allow: [{ host: 'env.example', port: 443 }] })
  }, BUDGET_MS)

  it('three green runs from tests/wdio with the console\'s base URL and tester, the TCs of the plan', () => {
    const f = ready()
    const result = localRun(f)
    expect(result.status, result.stderr || result.stdout).toBe(0)
    expect(body(result)).toMatchObject({ ok: true, status: 'green', candidateRevision: git(f.worktree, ['rev-parse', 'HEAD']) })
    expect(calls(f)).toHaveLength(3)
    expect(calls(f)[0]).toMatch(/tests\/wdio\|run regression -- --baseUrl=https:\/\/env\.example\/MicroStrategyLibrary\/ --params\.credentials\.username=tester_auto --params\.credentials\.password= --tcList=TC_FIX_01$/)
    expect(readJson(join(f.fixDir, 'work', 'local_runs.json'))).toMatchObject({ green: true, runs: [{ n: 1 }, { n: 2 }, { n: 3 }] })
  }, BUDGET_MS)

  it('attack: the runner\'s environment holds no token, no SSH agent, no AWS key, and a temporary HOME', () => {
    const f = ready()
    localRun(f)
    const env = readFileSync(f.seams.FAKE_ENV, 'utf8')
    for (const value of Object.values(SECRETS)) expect(env).not.toContain(value)
    expect(env).toMatch(/^HEADLESS=1$/m)
    expect(env).not.toContain(`HOME=${process.env.HOME}\n`)
  }, BUDGET_MS)

  it('live 2026-11-21 (403): the chromedriver of the system Chrome\'s build is provisioned outside the sandbox and staged in the run\'s TMPDIR in WDIO\'s cache layout; local_runs.json records it', () => {
    const f = ready()
    publishDriverZip(f)
    expect(localRun(f).status).toBe(0)
    const dir = `chromedriver/${CACHE}-${CHROME_BUILD}/chromedriver-${FOLDER}`
    // (the staged binary sits behind the chromedriver shim: chromedriver is the wrapper, chromedriver.real the driver)
    expect(readFileSync(f.seams.FAKE_STAGED, 'utf8').trim().split('\n')).toEqual([`${dir}/chromedriver`, `${dir}/chromedriver.real`])
    const shared = join(f.root, 'output', 'qa-wdio-fix-jobs', 'browser-cache', dir, 'chromedriver')
    expect(readJson(join(f.fixDir, 'work', 'local_runs.json')).browser).toEqual({
      chrome: { path: f.seams.QA_WDIO_FIX_CHROME, build: CHROME_BUILD },
      chromedriver: { build: CHROME_BUILD, exact: true, source: 'download', path: shared },
    })
    expect(readFileSync(shared, 'utf8')).toBe('#!/bin/sh\necho driver\n')
  }, BUDGET_MS)

  it('no driver to provision (no download, no service driver): the runs still happen, the reason is recorded', () => {
    const f = ready()
    expect(localRun(f).status).toBe(0)
    expect(readFileSync(f.seams.FAKE_STAGED, 'utf8').trim()).toBe('')
    expect(readJson(join(f.fixDir, 'work', 'local_runs.json')).browser).toMatchObject({ chromedriver: null, reason: expect.stringMatching(/download failed/) })
  }, BUDGET_MS)

  it('a red run stops the batch: exit 3, the red run recorded', () => {
    const f = ready()
    expect(localRun(f, { FAKE_RED_AT: '2' }).status).toBe(3)
    expect(calls(f)).toHaveLength(2)
    expect(readJson(join(f.fixDir, 'work', 'local_runs.json'))).toMatchObject({ green: false, runs: [{ n: 1, green: true }, { n: 2, green: false }] })
  }, BUDGET_MS)

  it('attack: refused (nothing run) when node_modules changed, the .git file changed, or candidate.json is not the HEAD', () => {
    // (Checkpoint F: the sandbox can no longer write either; the check also runs after every run, see runBatch below.)
    const f = ready()
    writeFileSync(join(f.worktree, 'tests', 'wdio', 'node_modules', 'wdio', 'index.js'), 'process.exit(0)\n')
    expect(body(localRun(f))).toMatchObject({ ok: false, status: 'refused', reason: expect.stringMatching(/node_modules/) })
    const g = ready()
    writeFileSync(join(g.worktree, '.git'), `gitdir: ${join(g.root, 'evil')}\n`)
    expect(body(localRun(g))).toMatchObject({ status: 'refused', reason: expect.stringMatching(/\.git/) })
    const h = ready()
    writeFileSync(join(h.fixDir, 'work', 'candidate.json'), JSON.stringify({ status: 'proposal-only', candidateRevision: 'x' }))
    expect(body(localRun(h))).toMatchObject({ status: 'refused', reason: expect.stringMatching(/candidate/) })
    expect([...calls(f), ...calls(g), ...calls(h)]).toEqual([])
  }, BUDGET_MS)
})

// Checkpoint F H2(a): the worktree's .git pointer and node_modules are checked again after every run; a change makes
// that run red and stops the batch (whatever the run's own result).
describe('runBatch', () => {
  const green = (n) => ({ n, exitCode: 0, green: true, reason: 'local-green', log: `work/local-run-${n}.log` })

  it('three green runs with the worktree intact after each', async () => {
    const checks = []
    const runs = await runBatch({ once: async (n) => green(n), integrity: async () => (checks.push('checked'), null) })
    expect(runs.map((r) => r.green)).toEqual([true, true, true])
    expect(checks).toHaveLength(3)
  })

  it('a changed worktree after run 2 makes run 2 red and stops the batch', async () => {
    let n = 0
    const runs = await runBatch({ once: async (k) => green(k), integrity: async () => (++n === 2 ? 'tests/wdio/node_modules differs' : null) })
    expect(runs).toHaveLength(2)
    expect(runs[1]).toMatchObject({ n: 2, green: false, reason: 'after run 2: tests/wdio/node_modules differs' })
  })
})
