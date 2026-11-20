#!/usr/bin/env node
// `run.sh worktree --mode approved-draft --repo <web-dossier checkout> --base <branch> --branch areview/<profile>/<tc>
// --path <dest>` (ADR 0055): a fresh worktree per fix. Fetches origin/<base>, removes a leftover worktree of
// the same path on the same fix branch (a previous attempt; never a folder that is not a worktree of --repo, never a
// worktree of another branch), adds the worktree on
// the fix branch reset to origin/<base> (-B), and copies tests/wdio/node_modules from the checkout (clonefile
// where the file system has it), so the headless runs need no install. The checkout's own HEAD never moves.
import { execFile as execFileCallback } from 'node:child_process'
import { existsSync, realpathSync } from 'node:fs'
import { mkdir } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { parseApprovedArgs } from './args.mjs'
import { isMain, runCli } from './cli.mjs'
import { fixBranchErrors } from './refs.mjs'

const execFile = promisify(execFileCallback)
export const WORKTREE_USAGE = 'worktree --mode approved-draft --repo <web-dossier checkout> --base <branch> --branch areview/<profile>/<tc> --path <dest>'
const SPEC = { usage: WORKTREE_USAGE, values: ['--repo', '--base', '--branch', '--path'], required: ['--repo', '--base', '--branch', '--path'] }
const NODE_MODULES = join('tests', 'wdio', 'node_modules')

export const parseWorktreeArgs = (argv) => {
  const options = parseApprovedArgs(SPEC, argv)
  const errors = [...fixBranchErrors(options.branch), ...(/^[\w./-]+$/.test(options.base) ? [] : ['--base must be a branch name'])]
  if (errors.length > 0) throw new Error(`${errors.join('; ')}. Usage: ${WORKTREE_USAGE}`)
  return { ...options, path: resolve(options.path), repo: resolve(options.repo) }
}

const git = async (cwd, args) => (await execFile('git', args, { cwd, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 })).stdout.trim()
const canonical = (path) => (existsSync(path) ? realpathSync(path) : path)
const refused = (reason) => ({ ok: false, status: 'refused', reason })

// The registered worktree at `path` as { branch } (short name, '' when detached), or null.
const registeredAt = async (repo, path) => {
  const blocks = (await git(repo, ['worktree', 'list', '--porcelain'])).split('\n\n').map((b) => b.split('\n'))
  const block = blocks.find((lines) => lines.some((l) => l.startsWith('worktree ') && canonical(l.slice('worktree '.length)) === canonical(path)))
  if (!block) return null
  const ref = block.find((l) => l.startsWith('branch ')) ?? ''
  return { branch: ref.replace(/^branch refs\/heads\//, '') }
}

const copyNodeModules = async (repo, path) => {
  const source = join(repo, NODE_MODULES)
  if (!existsSync(source)) return 'missing'
  try {
    await execFile('cp', ['-cR', source, join(path, NODE_MODULES)])
  } catch {
    await execFile('cp', ['-R', source, join(path, NODE_MODULES)])
  }
  return 'copied'
}

const fresh = async ({ repo, base, branch, path }) => {
  const leftover = await registeredAt(repo, path)
  if (leftover && leftover.branch !== branch) return refused(`${path} is a worktree of ${leftover.branch || 'a detached HEAD'}, not ${branch}; nothing removed`)
  if (leftover) await git(repo, ['worktree', 'remove', '--force', path])
  else if (existsSync(path)) return refused(`${path} exists and is not a worktree of ${repo}; nothing removed`)
  await git(repo, ['fetch', '--no-tags', 'origin', `+refs/heads/${base}:refs/remotes/origin/${base}`])
  await mkdir(dirname(path), { recursive: true })
  await git(repo, ['worktree', 'add', '-q', '-B', branch, path, `origin/${base}`])
  const nodeModules = await copyNodeModules(repo, path)
  return { ok: true, status: 'ready', worktree: path, branch, base: `origin/${base}`, sourceRevision: await git(path, ['rev-parse', 'HEAD']), nodeModules }
}

export async function addWorktree(options) {
  if (canonical(options.repo) === canonical(options.path)) return refused('--path is the checkout itself')
  try {
    return await fresh(options)
  } catch (error) {
    return refused(`git failed: ${String(error.stderr || error.message).trim().split('\n')[0]}`)
  }
}

if (isMain(import.meta.url)) await runCli(parseWorktreeArgs, addWorktree)
