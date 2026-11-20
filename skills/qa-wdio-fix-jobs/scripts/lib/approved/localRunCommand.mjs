#!/usr/bin/env node
// `run.sh local-run --mode approved-draft --case <caseId>` (ADR 0055; run by the scheduler, never by the agent):
// REQUIRED_LOCAL_RUNS headless runs of the plan's TCs on the committed candidate, stopping at the first red; the
// base URL and tester from the case's redacted console (parseFailedBuild). Refused, nothing run (security audit D):
//   - the script-written work/candidate.json is not status 'candidate' of the worktree's HEAD;
//   - the worktree's .git file / gitdir is not the one work/worktree.json recorded;
//   - tests/wdio/node_modules does not match the hash work/worktree.json recorded;
//   - the worktree holds anything uncommitted.
// The runner (npm; QA_WDIO_FIX_RUNNER under the test seams only) gets a scrubbed environment: PATH, a temporary
// HOME and TMPDIR, LANG and HEADLESS=1 (no tokens, no SSH agent, no cloud keys, nothing of the qa-skills .env).
// Each run is bounded by QA_WDIO_FIX_LOCAL_RUN_TIMEOUT_MS (default 15 min, so the batch stays within 45 min).
// Logs: work/local-run-<n>.log; verdict: work/local_runs.json { candidateRevision, runs, green, at }.
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { testSeamsOn } from '../../../../../lib/qa-review/testSeams.mjs'
import { parseFailedBuild } from '../extract/parseFailedBuild.mjs'
import { isMain, runCli } from './cli.mjs'
import { parseCaseArgs, withCase } from './context.mjs'
import { REQUIRED_LOCAL_RUNS } from './draftGate.mjs'
import { readJsonOrNull, writeJson } from './gateIo.mjs'
import { localGreen, localRunCommand } from './localRun.mjs'
import { treeDigest } from './nodeModulesIo.mjs'
import { gitPointer } from './worktreeCommand.mjs'

export const parseLocalRunArgs = parseCaseArgs('local-run')
export const DEFAULT_RUN_TIMEOUT_MS = 15 * 60 * 1000
const MAX_BUFFER = 64 * 1024 * 1024
const refused = (reason) => ({ ok: false, status: 'refused', reason })

const git = (cwd, args) => execFileSync('git', args, { cwd, encoding: 'utf8', env: { PATH: process.env.PATH, GIT_OPTIONAL_LOCKS: '0' } }).trim()

/** Pure: the runner's environment (security audit D). Test variables pass only under the test seams. */
export const runnerEnv = (env, home) => ({
  PATH: env.PATH ?? '/usr/bin:/bin', HOME: home, TMPDIR: home, LANG: env.LANG ?? 'en_US.UTF-8', HEADLESS: '1',
  ...(testSeamsOn(env) ? Object.fromEntries(Object.entries(env).filter(([k]) => k.startsWith('FAKE_'))) : {}),
})
const runnerOf = (env) => (testSeamsOn(env) && env.QA_WDIO_FIX_RUNNER) || 'npm'
const timeoutOf = (env) => Number(env.QA_WDIO_FIX_LOCAL_RUN_TIMEOUT_MS) || DEFAULT_RUN_TIMEOUT_MS

const integrityError = async (c, record) => {
  if (!record) return 'no work/worktree.json: run the worktree verb first'
  const pointer = await gitPointer(c.worktree).catch(() => ({ gitFile: null }))
  if (pointer.gitFile !== record.gitFile || pointer.gitdir !== record.gitdir) return 'the worktree .git file or its gitdir changed since the worktree verb'
  const modules = await treeDigest(join(c.worktree, 'tests', 'wdio', 'node_modules'))
  if (modules?.digest !== record.nodeModules?.digest) return 'tests/wdio/node_modules differs from the copy the worktree verb hashed'
  return null
}

const candidateError = (candidate, head) => (candidate?.status === 'candidate' && candidate.candidateRevision === head
  ? null : `work/candidate.json is not the candidate at HEAD ${head} (run candidate first)`)

const runOnce = async ({ c, env, command, home, n, caseIds }) => {
  const result = spawnSync(runnerOf(env), command.argv, { cwd: command.cwd, encoding: 'utf8', maxBuffer: MAX_BUFFER, timeout: timeoutOf(env), env: runnerEnv(env, home) })
  const output = `${result.stdout ?? ''}${result.stderr ?? ''}${result.error ? `\n${result.error.message}\n` : ''}`
  const log = join('work', `local-run-${n}.log`)
  await writeFile(join(c.fixDir, log), output)
  const exitCode = result.status ?? 1
  return { n, exitCode, ...localGreen({ exitCode, output, caseIds }), log }
}

const runBatch = async (input, runs = []) => {
  if (runs.length >= REQUIRED_LOCAL_RUNS || runs.some((r) => !r.green)) return runs
  return runBatch(input, [...runs, await runOnce({ ...input, n: runs.length + 1 })])
}

const consoleFacts = (path) => {
  try {
    const parsed = parseFailedBuild({ consoleText: readFileSync(path, 'utf8') })
    return /^https?:\/\/\S+$/.test(parsed.baseUrl ?? '') && /^[\w.@-]+$/.test(parsed.testerUsername ?? '') ? parsed : null
  } catch {
    return null
  }
}

const preflight = async (c) => {
  const integrity = await integrityError(c, await readJsonOrNull(c.files.worktreeRecord))
  if (integrity) return { error: integrity }
  if (git(c.worktree, ['status', '--porcelain', '--untracked-files=all']) !== '') return { error: 'the fix worktree has uncommitted changes' }
  const head = git(c.worktree, ['rev-parse', 'HEAD'])
  const stale = candidateError(await readJsonOrNull(c.files.candidate), head)
  if (stale) return { error: stale }
  const facts = consoleFacts(c.console)
  return facts ? { head, facts } : { error: `no base URL / tester in the case's console ${c.console}` }
}

export const localRun = withCase(async (c, env) => {
  const ready = await preflight(c)
  if (ready.error) return refused(ready.error)
  const caseIds = ((await readJsonOrNull(c.files.plan))?.authorization?.selected_cases ?? []).map((s) => s?.id).filter(Boolean)
  const command = localRunCommand({ worktree: c.worktree, baseUrl: ready.facts.baseUrl, tester: ready.facts.testerUsername, caseIds })
  const home = mkdtempSync(join(tmpdir(), 'qa-wdio-fix-home-'))
  try {
    const runs = await runBatch({ c, env, command, home, caseIds })
    const green = runs.length === REQUIRED_LOCAL_RUNS && runs.every((r) => r.green)
    await writeJson(c.files.localRuns, { candidateRevision: ready.head, runs, green, at: new Date().toISOString() })
    return { ok: green, status: green ? 'green' : 'red', candidateRevision: ready.head, runs, localRuns: c.files.localRuns }
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
})

if (isMain(import.meta.url)) await runCli(parseLocalRunArgs, (o) => localRun({ caseId: o.case }))
