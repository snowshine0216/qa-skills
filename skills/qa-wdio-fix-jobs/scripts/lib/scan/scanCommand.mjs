#!/usr/bin/env node
import { createHash } from 'node:crypto'
import { execFile as execFileCallback } from 'node:child_process'
import { realpathSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { SCANNER_VERSION, scanPatch } from './diffScan.mjs'

// `run.sh scan --worktree <web-dossier> --base <ref>`: scans the committed
// candidate (HEAD) against its merge base with <ref>. Read-only: git never takes
// optional locks, so not even the index stat cache is refreshed.
const execFile = promisify(execFileCallback)
const READ_ONLY_ENV = { ...process.env, GIT_OPTIONAL_LOCKS: '0' }
const DIFF_OPTIONS = ['-c', 'core.quotePath=false', 'diff', '--no-color', '--no-ext-diff', '--no-textconv', '--find-renames',
  '--unified=0', '--src-prefix=a/', '--dst-prefix=b/']
const USAGE = 'Usage: scan --worktree <path> --base <ref>'
const UNCOMMITTED = 'the worktree has uncommitted changes to tracked files; commit the candidate, then scan it'

const git = async (worktreePath, args) => (await execFile('git', args, { cwd: worktreePath, env: READ_ONLY_ENV,
  encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })).stdout
const revisionOf = async (worktreePath, ref) => (await git(worktreePath, ['rev-parse', '--verify', `${ref}^{commit}`])).trim()
const sha256 = text => createHash('sha256').update(text).digest('hex')

export async function scanWorktree({ worktreePath, baseRef }) {
  try {
    const candidateRevision = await revisionOf(worktreePath, 'HEAD')
    const baseRevision = await revisionOf(worktreePath, baseRef)
    if (await hasUncommittedChanges(worktreePath)) return refused(UNCOMMITTED)
    const base = (await git(worktreePath, ['merge-base', baseRevision, candidateRevision])).trim()
    const patch = await git(worktreePath, [...DIFF_OPTIONS, base, candidateRevision, '--'])
    return { ok: true, base, ...scanResult(candidateRevision, patch) }
  } catch (error) {
    return refused(`cannot scan the worktree: ${error.message.split('\n')[0]}`)
  }
}

const hasUncommittedChanges = async worktreePath =>
  (await git(worktreePath, ['status', '--porcelain', '--untracked-files=no'])).trim() !== ''

const refused = error => ({ ok: false, errors: [error] })

// The safetyScan object is the safety-scan event body for `run.sh record`.
function scanResult(candidateRevision, patch) {
  const { flags, findings } = scanPatch(patch)
  return { safetyScan: { kind: 'safety-scan', candidateRevision, flags: flags.length > 0 ? flags : 'none',
    scannerVersion: SCANNER_VERSION, patchDigest: `sha256:${sha256(patch)}` }, findings }
}

function parseArgs(argv) {
  const [worktreeFlag, worktreePath, baseFlag, baseRef, ...rest] = argv
  if (worktreeFlag !== '--worktree' || !worktreePath || baseFlag !== '--base' || !baseRef || rest.length > 0) throw new Error(USAGE)
  return { worktreePath, baseRef }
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
