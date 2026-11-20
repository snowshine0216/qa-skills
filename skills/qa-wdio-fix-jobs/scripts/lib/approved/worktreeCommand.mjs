#!/usr/bin/env node
// `run.sh worktree --mode approved-draft --case <caseId>` (ADR 0055; run by the scheduler before session D): a fresh
// web-dossier worktree per fix, everything derived from the case (approved/context.mjs): the profile's checkout,
// <dataRoot>/output/automation-review/fix-worktrees/<profile>/<job>-<tc>, branch areview/<profile>/<job>-<tc> reset to
// the fetched origin/<profile branch>. A leftover worktree of the same path AND branch (an earlier attempt) is
// removed; any other folder or worktree there is refused, never removed. tests/wdio/node_modules is copied from the
// checkout (clonefile where available) and hashed. The facts go to the script-written work/worktree.json
// { sourceRevision, base, branch, worktree, gitFile, gitdir, nodeModules, at }: validate binds the plan's
// source_revision to it, local-run checks the .git file and the node_modules hash against it.
import { execFile as execFileCallback } from 'node:child_process'
import { existsSync, realpathSync } from 'node:fs'
import { mkdir, readFile, realpath } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { isMain, runCli } from './cli.mjs'
import { parseCaseArgs, withCase } from './context.mjs'
import { writeJson } from './gateIo.mjs'
import { treeDigest } from './nodeModulesIo.mjs'

const execFile = promisify(execFileCallback)
const NODE_MODULES = join('tests', 'wdio', 'node_modules')
export const parseWorktreeArgs = parseCaseArgs('worktree')

const git = async (cwd, args) => (await execFile('git', args, { cwd, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 })).stdout.trim()
const canonical = (path) => (existsSync(path) ? realpathSync(path) : path)
const refused = (reason) => ({ ok: false, status: 'refused', reason })

// The registered worktree at `path` as { branch } (short name, '' when detached), or null.
const registeredAt = async (repo, path) => {
  const blocks = (await git(repo, ['worktree', 'list', '--porcelain'])).split('\n\n').map((b) => b.split('\n'))
  const block = blocks.find((lines) => lines.some((l) => l.startsWith('worktree ') && canonical(l.slice('worktree '.length)) === canonical(path)))
  if (!block) return null
  return { branch: (block.find((l) => l.startsWith('branch ')) ?? '').replace(/^branch refs\/heads\//, '') }
}

const copyNodeModules = async (repo, path) => {
  const source = join(repo, NODE_MODULES)
  if (!existsSync(source)) return null
  await execFile('cp', ['-cR', source, join(path, NODE_MODULES)]).catch(() => execFile('cp', ['-R', source, join(path, NODE_MODULES)]))
  return treeDigest(join(path, NODE_MODULES))
}

/** The .git file of the worktree and the gitdir it names (realpath). */
export const gitPointer = async (worktree) => {
  const gitFile = await readFile(join(worktree, '.git'), 'utf8')
  const named = gitFile.match(/^gitdir: (.+)$/m)?.[1]?.trim()
  return { gitFile, gitdir: named ? await realpath(resolve(worktree, named)).catch(() => null) : null }
}

const fresh = async (c) => {
  const leftover = await registeredAt(c.repo, c.worktree)
  if (leftover && leftover.branch !== c.branch) return refused(`${c.worktree} is a worktree of ${leftover.branch || 'a detached HEAD'}, not ${c.branch}; nothing removed`)
  if (leftover) await git(c.repo, ['worktree', 'remove', '--force', c.worktree])
  else if (existsSync(c.worktree)) return refused(`${c.worktree} exists and is not a worktree of ${c.repo}; nothing removed`)
  await git(c.repo, ['fetch', '--no-tags', 'origin', `+refs/heads/${c.baseBranch}:refs/remotes/origin/${c.baseBranch}`])
  await mkdir(dirname(c.worktree), { recursive: true })
  await git(c.repo, ['worktree', 'add', '-q', '-B', c.branch, c.worktree, c.base])
  const record = {
    sourceRevision: await git(c.worktree, ['rev-parse', 'HEAD']), base: c.base, branch: c.branch, worktree: c.worktree,
    ...(await gitPointer(c.worktree)), nodeModules: await copyNodeModules(c.repo, c.worktree), at: new Date().toISOString(),
  }
  await writeJson(c.files.worktreeRecord, record)
  return { ok: true, status: 'ready', worktree: c.worktree, branch: c.branch, base: c.base, sourceRevision: record.sourceRevision, nodeModules: record.nodeModules }
}

export const addWorktree = withCase(async (c) => {
  if (canonical(c.repo) === canonical(c.worktree)) return refused('the worktree path is the checkout itself')
  try {
    return await fresh(c)
  } catch (error) {
    return refused(`git failed: ${String(error.stderr || error.message).trim().split('\n')[0]}`)
  }
})

if (isMain(import.meta.url)) await runCli(parseWorktreeArgs, (o) => addWorktree({ caseId: o.case }))
