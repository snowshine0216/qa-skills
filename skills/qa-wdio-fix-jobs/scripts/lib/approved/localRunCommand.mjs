#!/usr/bin/env node
// `run.sh local-run --mode approved-draft --run-dir <dir> --worktree <fix worktree> --base-url <url> --tester <user>`
// (ADR 0055): REQUIRED_LOCAL_RUNS headless runs of the plan's TCs on the committed candidate, one after the
// other, stopping at the first red. Each run's output goes to work/local-run-<n>.log; the verdict to
// work/local_runs.json { candidateRevision, runs: [{ n, exitCode, green, reason, log }], green, at }, which
// `publish` reads (approved/draftGate.mjs). Refused (exit 3, nothing run) when the worktree holds anything
// uncommitted. The runner is npm; QA_WDIO_FIX_RUNNER replaces it in tests only.
import { execFileSync, spawnSync } from 'node:child_process'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { parseApprovedArgs } from './args.mjs'
import { isMain, runCli } from './cli.mjs'
import { REQUIRED_LOCAL_RUNS } from './draftGate.mjs'
import { readJsonOrNull, runFiles, writeJson } from './gateIo.mjs'
import { localGreen, localRunCommand } from './localRun.mjs'

export const LOCAL_RUN_USAGE = 'local-run --mode approved-draft --run-dir <dir> --worktree <path> --base-url <http(s) url> --tester <user>'
const SPEC = { usage: LOCAL_RUN_USAGE, values: ['--run-dir', '--worktree', '--base-url', '--tester'], required: ['--run-dir', '--worktree', '--base-url', '--tester'] }
const RUN_TIMEOUT_MS = 30 * 60 * 1000
const MAX_BUFFER = 64 * 1024 * 1024

export const parseLocalRunArgs = (argv) => {
  const options = parseApprovedArgs(SPEC, argv)
  if (!/^https?:\/\/[^\s]+$/.test(options.baseUrl)) throw new Error(`--base-url must be an http(s) URL. Usage: ${LOCAL_RUN_USAGE}`)
  if (!/^[\w.@-]+$/.test(options.tester)) throw new Error(`--tester must be a user name. Usage: ${LOCAL_RUN_USAGE}`)
  return options
}

const git = (cwd, args) => execFileSync('git', args, { cwd, encoding: 'utf8', env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' } }).trim()
const runner = (env) => env.QA_WDIO_FIX_RUNNER || 'npm'

const runOnce = async ({ command, runDir, n, caseIds }) => {
  const result = spawnSync(runner(process.env), command.argv, {
    cwd: command.cwd, encoding: 'utf8', maxBuffer: MAX_BUFFER, timeout: RUN_TIMEOUT_MS, env: { ...process.env, ...command.env },
  })
  const output = `${result.stdout ?? ''}${result.stderr ?? ''}${result.error ? `\n${result.error.message}\n` : ''}`
  const log = join('work', `local-run-${n}.log`)
  await writeFile(join(runDir, log), output)
  const exitCode = result.status ?? 1
  return { n, exitCode, ...localGreen({ exitCode, output, caseIds }), log }
}

const runBatch = async (input, runs = []) => {
  if (runs.length >= REQUIRED_LOCAL_RUNS || runs.some((r) => !r.green)) return runs
  return runBatch(input, [...runs, await runOnce({ ...input, n: runs.length + 1 })])
}

export async function localRun({ runDir, worktree, baseUrl, tester }) {
  const plan = await readJsonOrNull(runFiles(runDir).plan)
  const caseIds = (plan?.authorization?.selected_cases ?? []).map((c) => c?.id).filter(Boolean)
  if (git(worktree, ['status', '--porcelain', '--untracked-files=all']) !== '') {
    return { ok: false, status: 'refused', reason: 'the fix worktree has uncommitted changes; run candidate first (the runs must be of the committed candidate)' }
  }
  const candidateRevision = git(worktree, ['rev-parse', 'HEAD'])
  const runs = await runBatch({ command: localRunCommand({ worktree, baseUrl, tester, caseIds }), runDir, caseIds })
  const green = runs.length === REQUIRED_LOCAL_RUNS && runs.every((r) => r.green)
  await writeJson(runFiles(runDir).localRuns, { candidateRevision, runs, green, at: new Date().toISOString() })
  return { ok: green, status: green ? 'green' : 'red', candidateRevision, runs, localRuns: runFiles(runDir).localRuns }
}

if (isMain(import.meta.url)) await runCli(parseLocalRunArgs, localRun)
