#!/usr/bin/env node
// `run.sh local-run --mode approved-draft --case <caseId>` (ADR 0055; run by the scheduler, never by the agent):
// REQUIRED_LOCAL_RUNS headless runs of the plan's TCs on the committed candidate, stopping at the first red; the
// base URL and tester from the case's redacted console (parseFailedBuild). Refused, nothing run (security audit D):
//   - the worktree's .git file / gitdir is not the one work/worktree.json recorded;
//   - tests/wdio/node_modules does not match the hash work/worktree.json recorded;
//   - the script-written work/candidate.json is not status 'candidate' of the worktree's HEAD;
//   - the worktree holds anything uncommitted.
// The same integrity check runs again after every run (worktreeIntegrity.mjs, Checkpoint F H2(a)): a change makes that
// run red and stops the batch. The preflight's git runs against the recorded gitdir (repoIsolation.mjs).
// The runner (npm; QA_WDIO_FIX_RUNNER under the test seams only) runs under the OS sandbox (owner option A,
// sandboxIo.mjs: macOS sandbox-exec with the sandboxProfile.mjs policy, Chrome with --no-sandbox behind the
// chromedriver shim, network only through the egress proxy that admits the case's Library host) and with a scrubbed
// environment (runnerEnv.mjs): PATH, LANG and HEADLESS=1, a temporary HOME / TMPDIR (no tokens, no SSH agent, no
// cloud keys, nothing of the qa-skills .env). No sandbox-exec (not macOS) → refused: the run never happens
// unsandboxed. The profile and the egress decisions are saved to work/sandbox.sb and work/egress.json.
// Before the first run, outside the sandbox, the chromedriver of the system Chrome's build is provisioned
// (driverCacheIo.mjs: WDIO's launcher downloads it otherwise, which the egress proxy refuses, live 2026-11-21) and
// staged into every run's TMPDIR; the system Chrome and the test seams' download base are QA_WDIO_FIX_CHROME /
// QA_WDIO_FIX_CFT_BASE_URL under the test seams only.
// Each run is bounded by QA_WDIO_FIX_LOCAL_RUN_TIMEOUT_MS (default 15 min, so the batch stays within 45 min).
// Logs: work/local-run-<n>.log; verdict: work/local_runs.json { candidateRevision, runs, green, browser, at }.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { writeFile } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { credentialKey, hostOf } from '../../../../../lib/credential-store/keys.mjs'
import { readCredential } from '../../../../../lib/credential-store/storeIo.mjs'
import { testSeamsOn } from '../../../../../lib/qa-review/testSeams.mjs'
import { parseFailedBuild } from '../extract/parseFailedBuild.mjs'
import { isMain, runCli } from './cli.mjs'
import { parseCaseArgs, withCase } from './context.mjs'
import { REQUIRED_LOCAL_RUNS } from './draftGate.mjs'
import { provisionDriver } from './driverCacheIo.mjs'
import { allowListOf } from './egressProxy.mjs'
import { readJsonOrNull, writeJson } from './gateIo.mjs'
import { localGreen, localRunCommand, redactPassword } from './localRun.mjs'
import { isolatedGit, repoIsolation } from './repoIsolation.mjs'
import { runnerEnv } from './runnerEnv.mjs'
import { REAL_CHROME, runSandboxed, sandboxAvailable, sandboxPaths } from './sandboxIo.mjs'
import { integrityError } from './worktreeIntegrity.mjs'

export { runnerEnv }
export const parseLocalRunArgs = parseCaseArgs('local-run')
export const DEFAULT_RUN_TIMEOUT_MS = 15 * 60 * 1000
const CODE_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', '..')
const refused = (reason) => ({ ok: false, status: 'refused', reason })

const git = (cwd, args, isolation) => {
  const call = isolatedGit(isolation, args, { PATH: process.env.PATH, GIT_OPTIONAL_LOCKS: '0' })
  return execFileSync('git', call.args, { cwd, encoding: 'utf8', env: call.env }).trim()
}

const runnerOf = (env) => (testSeamsOn(env) && env.QA_WDIO_FIX_RUNNER) || 'npm'
const seam = (env, key) => (testSeamsOn(env) && env[key]) || undefined
const timeoutOf = (env) => Number(env.QA_WDIO_FIX_LOCAL_RUN_TIMEOUT_MS) || DEFAULT_RUN_TIMEOUT_MS

const candidateError = (candidate, head) => (candidate?.status === 'candidate' && candidate.candidateRevision === head
  ? null : `work/candidate.json is not the candidate at HEAD ${head} (run candidate first)`)

/** One sandboxed run of the batch (exported for the owner's live trial of the same path). */
export const runOnce = async ({ c, env, command, n, caseIds, sandbox, password = '' }) => {
  const result = await runSandboxed({ runner: runnerOf(env), argv: command.argv, cwd: command.cwd, env: runnerEnv(env), timeoutMs: timeoutOf(env), ...sandbox })
  const output = redactPassword(`${result.output}${result.timedOut ? '\n(timed out)\n' : ''}`, password)
  await writeFile(join(c.fixDir, 'work', 'sandbox.sb'), redactPassword(result.profile, password))
  await writeJson(join(c.fixDir, 'work', 'egress.json'), { allow: sandbox.allow, decisions: result.decisions })
  const log = join('work', `local-run-${n}.log`)
  await writeFile(join(c.fixDir, log), output)
  const exitCode = result.status ?? 1
  return { n, exitCode, ...localGreen({ exitCode, output, caseIds }), log }
}

/**
 * The batch: once(n) runs n, integrity() checks the worktree after it (null = intact); a red run or a changed
 * worktree stops it. @returns {Promise<object[]>} the runs
 */
export const runBatch = async (steps, runs = []) => {
  if (runs.length >= REQUIRED_LOCAL_RUNS || runs.some((r) => !r.green)) return runs
  const run = await steps.once(runs.length + 1)
  const broken = await steps.integrity()
  return runBatch(steps, [...runs, broken ? { ...run, green: false, reason: `after run ${run.n}: ${broken}` } : run])
}

/** The sandbox of the case: its paths, the egress allow list of its base URL and the staged chromedriver (or null). */
export const sandboxOf = async (c, baseUrl, driver = null) => ({
  paths: await sandboxPaths({ worktree: c.worktree, evidenceDir: c.fixDir, dataRoot: c.dataRoot, envRoots: [c.dataRoot, CODE_ROOT, c.repo] }),
  allow: allowListOf([baseUrl]),
  driver,
})

/** The chromedriver of the run, provisioned outside the sandbox (driverCacheIo.mjs). */
export const browserOf = (c, env) => provisionDriver({
  dataRoot: c.dataRoot, chrome: seam(env, 'QA_WDIO_FIX_CHROME') ?? REAL_CHROME, baseUrl: seam(env, 'QA_WDIO_FIX_CFT_BASE_URL'),
  serviceDriver: join(c.worktree, 'tests', 'wdio', 'node_modules', 'chromedriver', 'lib', 'chromedriver', 'chromedriver'),
  host: { platform: process.platform, arch: process.arch }, home: homedir(), userTemp: tmpdir(), env,
})

export const consoleFacts = (path) => {
  try {
    const parsed = parseFailedBuild({ consoleText: readFileSync(path, 'utf8') })
    return /^https?:\/\/\S+$/.test(parsed.baseUrl ?? '') && /^[\w.@-]+$/.test(parsed.testerUsername ?? '') ? parsed : null
  } catch {
    return null
  }
}

const preflight = async (c) => {
  const record = await readJsonOrNull(c.files.worktreeRecord)
  const integrity = await integrityError(c, record)
  if (integrity) return { error: integrity }
  const isolation = repoIsolation({ gitdir: record.gitdir, worktree: c.worktree })
  if (git(c.worktree, ['status', '--porcelain', '--untracked-files=all'], isolation) !== '') return { error: 'the fix worktree has uncommitted changes' }
  const head = git(c.worktree, ['rev-parse', 'HEAD'], isolation)
  const stale = candidateError(await readJsonOrNull(c.files.candidate), head)
  if (stale) return { error: stale }
  const facts = consoleFacts(c.console)
  return facts ? { head, facts, record } : { error: `no base URL / tester in the case's console ${c.console}` }
}

// D7: the tester's password from the credential store (.env managed block of the main checkout); '' when absent.
const storedPassword = async (c, facts, env) => (await readCredential({
  envPath: join(c.dataRoot, '.env'), key: credentialKey({ host: hostOf(facts.baseUrl), user: facts.testerUsername }),
})) ?? ''

export const localRun = withCase(async (c, env) => {
  if (!sandboxAvailable()) return refused('no OS sandbox (macOS sandbox-exec) on this machine: the local run never runs unsandboxed')
  const ready = await preflight(c)
  if (ready.error) return refused(ready.error)
  const caseIds = ((await readJsonOrNull(c.files.plan))?.authorization?.selected_cases ?? []).map((s) => s?.id).filter(Boolean)
  const password = await storedPassword(c, ready.facts, env)
  const command = localRunCommand({ worktree: c.worktree, baseUrl: ready.facts.baseUrl, tester: ready.facts.testerUsername, caseIds, password })
  const browser = await browserOf(c, env)
  const sandbox = await sandboxOf(c, ready.facts.baseUrl, browser.stage)
  const runs = await runBatch({
    once: (n) => runOnce({ c, env, command, n, caseIds, sandbox, password }),
    integrity: () => integrityError(c, ready.record),
  })
  const green = runs.length === REQUIRED_LOCAL_RUNS && runs.every((r) => r.green)
  await writeJson(c.files.localRuns, { candidateRevision: ready.head, runs, green, sandboxed: true, browser: browser.record, at: new Date().toISOString() })
  return { ok: green, status: green ? 'green' : 'red', candidateRevision: ready.head, runs, localRuns: c.files.localRuns }
})

if (isMain(import.meta.url)) await runCli(parseLocalRunArgs, (o) => localRun({ caseId: o.case }))
