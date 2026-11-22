#!/usr/bin/env node
import { createHash } from 'node:crypto'
import { execFile as execFileCallback } from 'node:child_process'
import { realpathSync, statSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { isolatedGit } from '../approved/repoIsolation.mjs'
import { SCANNER_VERSION, scanPatch } from './diffScan.mjs'

// `run.sh scan --worktree <web-dossier> --base <ref>`: scans the committed
// candidate (HEAD) against its merge base with <ref>. Read-only: git never takes
// optional locks, so not even the index stat cache is refreshed. The worktree
// must hold exactly the candidate: the reruns would run any other file unscanned.
const execFile = promisify(execFileCallback)
const READ_ONLY_ENV = { ...process.env, GIT_OPTIONAL_LOCKS: '0' }
const DIFF_OPTIONS = ['-c', 'core.quotePath=false', 'diff', '--no-color', '--no-ext-diff', '--no-textconv', '--find-renames',
  '--no-relative', '--unified=0', '--src-prefix=a/', '--dst-prefix=b/']
const USAGE = 'Usage: scan --worktree <path> --base <ref> [--run-dir <run-dir>]'
const NOT_THE_CANDIDATE = 'the worktree has uncommitted changes or untracked files that are not gitignored; ' +
  'commit the candidate (or remove the files), then scan it'
const EMPTY_PATCH = 'the candidate has no changes against the base; check --base'

// isolation (approved-draft, approved/repoIsolation.mjs): the recorded gitdir and no fsmonitor / hooks; none on the
// human path.
const git = async (worktreePath, args, isolation) => {
  const call = isolatedGit(isolation, args, READ_ONLY_ENV)
  return (await execFile('git', call.args, { cwd: worktreePath, env: call.env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })).stdout
}
const revisionOf = async (worktreePath, ref, isolation) => (await git(worktreePath, ['rev-parse', '--verify', `${ref}^{commit}`], isolation)).trim()
const sha256 = text => createHash('sha256').update(text).digest('hex')

export async function scanWorktree({ worktreePath, baseRef, gitIsolation }) {
  if (!isDirectory(worktreePath)) return refused(`worktree not found: ${worktreePath}`)
  try {
    const candidateRevision = await revisionOf(worktreePath, 'HEAD', gitIsolation)
    const baseRevision = await revisionOf(worktreePath, baseRef, gitIsolation)
    if (await differsFromCandidate(worktreePath, gitIsolation)) return refused(NOT_THE_CANDIDATE)
    const base = (await git(worktreePath, ['merge-base', baseRevision, candidateRevision], gitIsolation)).trim()
    const patch = await candidatePatch(worktreePath, base, candidateRevision, gitIsolation)
    if (patch === '') return refused(EMPTY_PATCH)
    return { ok: true, base, ...scanResult(candidateRevision, patch) }
  } catch (error) {
    return refused(`cannot scan the worktree: ${error.message.split('\n')[0]}`)
  }
}

/** The patch the scan reads: the candidate against its merge base (approved-draft reuses it, ADR 0055). */
export const candidatePatch = (worktreePath, base, candidateRevision, isolation) =>
  git(worktreePath, [...DIFF_OPTIONS, base, candidateRevision, '--'], isolation)

const isDirectory = path => statSync(path, { throwIfNoEntry: false })?.isDirectory() === true

const differsFromCandidate = async (worktreePath, isolation) =>
  (await git(worktreePath, ['status', '--porcelain', '--untracked-files=all'], isolation)).trim() !== ''

const refused = error => ({ ok: false, errors: [error] })

// The safetyScan object lists the risky-change flags for this candidate (ADR-0039 §5).
function scanResult(candidateRevision, patch) {
  const { flags, findings } = scanPatch(patch)
  return { safetyScan: { kind: 'safety-scan', candidateRevision, flags: flags.length > 0 ? flags : 'none',
    scannerVersion: SCANNER_VERSION, patchDigest: `sha256:${sha256(patch)}` }, findings }
}

// --worktree and --base, each once with a value, in any order. An optional --run-dir names the run folder for
// run.sh's stamp and trace only; the scan ignores it.
const REQUIRED_OPTIONS = { '--worktree': 'worktreePath', '--base': 'baseRef' }
const OPTION_NAMES = { ...REQUIRED_OPTIONS, '--run-dir': 'runDir' }

function parseArgs(argv) {
  let options = {}
  for (let index = 0; index < argv.length; index += 2) {
    const [flag, value] = [argv[index], argv[index + 1]]
    const name = OPTION_NAMES[flag]
    if (!name || Object.hasOwn(options, name) || !value || value.startsWith('--')) throw new Error(USAGE)
    options = { ...options, [name]: value }
  }
  if (Object.values(REQUIRED_OPTIONS).some(name => !Object.hasOwn(options, name))) throw new Error(USAGE)
  const { runDir: _runDir, ...scanOptions } = options
  return scanOptions
}

const invokedPath = () => {
  try {
    return realpathSync(resolve(process.argv[1]))
  } catch {
    return resolve(process.argv[1])
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === invokedPath()) {
  try {
    const result = await scanWorktree(parseArgs(process.argv.slice(2)))
    process.stdout.write(`${JSON.stringify(result)}\n`)
    process.exitCode = result.ok ? 0 : 3
  } catch (error) {
    process.stderr.write(`${error.message}\n`)
    process.exitCode = 1
  }
}
