#!/usr/bin/env node
// `run.sh local-run --mode approved-draft --case <caseId>` (ADR 0055; run by the scheduler, never by the agent):
// REQUIRED_LOCAL_RUNS headless runs of the plan's TCs on the committed candidate, stopping at the first red; the
// base URL and tester from the case's redacted console (parseFailedBuild). Refused, nothing run (security audit D):
//   - the script-written work/candidate.json is not status 'candidate' of the worktree's HEAD;
//   - the worktree's .git file / gitdir is not the one work/worktree.json recorded;
//   - tests/wdio/node_modules does not match the hash work/worktree.json recorded;
//   - the worktree holds anything uncommitted.
// The runner (npm; QA_WDIO_FIX_RUNNER under the test seams only) runs under the OS sandbox (owner option A,
// sandboxIo.mjs: macOS sandbox-exec with the sandboxProfile.mjs policy, Chrome with --no-sandbox behind the
// chromedriver shim, network only through the egress proxy that admits the case's Library host) and with a scrubbed
// environment: PATH, LANG and HEADLESS=1, a temporary HOME / TMPDIR (no tokens, no SSH agent, no cloud keys, nothing
// of the qa-skills .env). No sandbox-exec (not macOS) → refused: the run never happens unsandboxed. The profile and
// the egress decisions are saved to work/sandbox.sb and work/egress.json.
// Each run is bounded by QA_WDIO_FIX_LOCAL_RUN_TIMEOUT_MS (default 15 min, so the batch stays within 45 min).
// Logs: work/local-run-<n>.log; verdict: work/local_runs.json { candidateRevision, runs, green, at }.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { testSeamsOn } from '../../../../../lib/qa-review/testSeams.mjs'
import { parseFailedBuild } from '../extract/parseFailedBuild.mjs'
import { isMain, runCli } from './cli.mjs'
import { parseCaseArgs, withCase } from './context.mjs'
import { REQUIRED_LOCAL_RUNS } from './draftGate.mjs'
import { readJsonOrNull, writeJson } from './gateIo.mjs'
import { localGreen, localRunCommand } from './localRun.mjs'
import { treeDigest } from './nodeModulesIo.mjs'
import { gitPointer } from './worktreeCommand.mjs'
import { allowListOf } from './egressProxy.mjs'
import { runSandboxed, sandboxAvailable, sandboxPaths } from './sandboxIo.mjs'

export const parseLocalRunArgs = parseCaseArgs('local-run')
export const DEFAULT_RUN_TIMEOUT_MS = 15 * 60 * 1000
const CODE_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', '..')
const refused = (reason) => ({ ok: false, status: 'refused', reason })

const git = (cwd, args) => execFileSync('git', args, { cwd, encoding: 'utf8', env: { PATH: process.env.PATH, GIT_OPTIONAL_LOCKS: '0' } }).trim()

/** Pure: the runner's environment (security audit D; HOME / TMPDIR come from the sandbox). Test variables pass only under the test seams. */
export const runnerEnv = (env) => ({
  PATH: env.PATH ?? '/usr/bin:/bin', LANG: env.LANG ?? 'en_US.UTF-8', HEADLESS: '1',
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

/** One sandboxed run of the batch (exported for the owner's live trial of the same path). */
export const runOnce = async ({ c, env, command, n, caseIds, sandbox }) => {
  const result = await runSandboxed({ runner: runnerOf(env), argv: command.argv, cwd: command.cwd, env: runnerEnv(env), timeoutMs: timeoutOf(env), ...sandbox })
  const output = `${result.output}${result.timedOut ? '\n(timed out)\n' : ''}`
  await writeFile(join(c.fixDir, 'work', 'sandbox.sb'), result.profile)
  await writeJson(join(c.fixDir, 'work', 'egress.json'), { allow: sandbox.allow, decisions: result.decisions })
  const log = join('work', `local-run-${n}.log`)
  await writeFile(join(c.fixDir, log), output)
  const exitCode = result.status ?? 1
  return { n, exitCode, ...localGreen({ exitCode, output, caseIds }), log }
}

const runBatch = async (input, runs = []) => {
  if (runs.length >= REQUIRED_LOCAL_RUNS || runs.some((r) => !r.green)) return runs
  return runBatch(input, [...runs, await runOnce({ ...input, n: runs.length + 1 })])
}

/** The sandbox of the case: its paths and the egress allow list of its base URL. */
export const sandboxOf = async (c, baseUrl) => ({
  paths: await sandboxPaths({ worktree: c.worktree, evidenceDir: c.fixDir, dataRoot: c.dataRoot, envRoots: [c.dataRoot, CODE_ROOT, c.repo] }),
  allow: allowListOf([baseUrl]),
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
  if (!sandboxAvailable()) return refused('no OS sandbox (macOS sandbox-exec) on this machine: the local run never runs unsandboxed')
  const ready = await preflight(c)
  if (ready.error) return refused(ready.error)
  const caseIds = ((await readJsonOrNull(c.files.plan))?.authorization?.selected_cases ?? []).map((s) => s?.id).filter(Boolean)
  const command = localRunCommand({ worktree: c.worktree, baseUrl: ready.facts.baseUrl, tester: ready.facts.testerUsername, caseIds })
  const sandbox = await sandboxOf(c, ready.facts.baseUrl)
  const runs = await runBatch({ c, env, command, caseIds, sandbox })
  const green = runs.length === REQUIRED_LOCAL_RUNS && runs.every((r) => r.green)
  await writeJson(c.files.localRuns, { candidateRevision: ready.head, runs, green, sandboxed: true, at: new Date().toISOString() })
  return { ok: green, status: green ? 'green' : 'red', candidateRevision: ready.head, runs, localRuns: c.files.localRuns }
})

if (isMain(import.meta.url)) await runCli(parseLocalRunArgs, (o) => localRun({ caseId: o.case }))
