// I/O: create or reuse the WDIO git worktree from origin/m2021.
// Origin HEAD stays put. Tests inject WEB_DOSSIER_ROOT and QA_WDIO_WORKTREE.
import { execFileSync } from 'node:child_process'
import { mkdirSync, realpathSync, rmSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { WDIO_BRANCH } from '../plan/authoringTargets.mjs'
import { resolveWebDossierRoot, resolveWdioWorktree } from './paths.mjs'

const GIT_TIMEOUT_MS = 4000
// MEASURED 2026-08-24: Documents web-dossier 18537 files, git worktree add 2.083s idle,
// origin HEAD unmoved. 8000 is ~3.8x that idle sample.
const WORKTREE_ADD_TIMEOUT_MS = 8000
const ORIGIN_BASE = 'refs/remotes/origin/m2021'

export class WorktreeError extends Error {
  constructor(message) {
    super(message)
    this.name = 'WorktreeError'
  }
}

function git(cwd, args, timeout = GIT_TIMEOUT_MS) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', timeout }).trim()
}

function canonical(path) {
  try {
    return realpathSync(path)
  } catch {
    return resolve(path)
  }
}

function headsRef(branch) {
  return `refs/heads/${branch}`
}

function refExists(cwd, ref) {
  try {
    git(cwd, ['show-ref', '--verify', '--quiet', ref])
    return true
  } catch (error) {
    if (error.status === 1) return false
    throw error
  }
}

function originSnapshot(cwd) {
  return {
    head: git(cwd, ['rev-parse', 'HEAD']),
    branch: git(cwd, ['branch', '--show-current']),
  }
}

function assertUnmoved(cwd, before) {
  const after = originSnapshot(cwd)
  if (after.head !== before.head || after.branch !== before.branch) {
    throw new WorktreeError('origin HEAD would have to move')
  }
}

function parseWorktreeList(output) {
  return String(output).split('\n\n').flatMap((block) => {
    const lines = block.split('\n').filter(Boolean)
    const pathLine = lines.find((line) => line.startsWith('worktree '))
    if (!pathLine) return []
    const branchLine = lines.find((line) => line.startsWith('branch '))
    return [{
      path: pathLine.slice('worktree '.length),
      ref: branchLine ? branchLine.slice('branch '.length) : '',
    }]
  })
}

function listed(cwd) {
  return parseWorktreeList(git(cwd, ['worktree', 'list', '--porcelain']))
}

function existingAt(cwd, worktreePath) {
  const want = canonical(worktreePath)
  return listed(cwd).find((entry) => canonical(entry.path) === want) ?? null
}

function shortBranch(ref) {
  return ref.startsWith('refs/heads/') ? ref.slice('refs/heads/'.length) : ref
}

function ensureBaseRef(cwd) {
  if (refExists(cwd, ORIGIN_BASE)) return
  git(cwd, ['fetch', '--no-tags', 'origin', `m2021:${ORIGIN_BASE}`], WORKTREE_ADD_TIMEOUT_MS)
}

function removeFailedAdd(cwd, worktreePath) {
  try {
    git(cwd, ['worktree', 'remove', '--force', worktreePath], WORKTREE_ADD_TIMEOUT_MS)
  } catch {
    // ignore
  }
  try {
    rmSync(worktreePath, { recursive: true, force: true })
  } catch {
    // ignore
  }
}

function addWorktree(cwd, worktreePath, branch) {
  mkdirSync(dirname(worktreePath), { recursive: true })
  try {
    if (refExists(cwd, headsRef(branch))) {
      git(cwd, ['worktree', 'add', '-q', worktreePath, branch], WORKTREE_ADD_TIMEOUT_MS)
      return
    }
    git(cwd, ['worktree', 'add', '-q', '-b', branch, worktreePath, 'origin/m2021'], WORKTREE_ADD_TIMEOUT_MS)
  } catch (error) {
    removeFailedAdd(cwd, worktreePath)
    throw error
  }
}

const present = (value) => String(value ?? '').trim()

function assertVitestInjection(env, options) {
  if (!present(env?.VITEST)) return
  const origin = present(options.originRoot) || present(env.WEB_DOSSIER_ROOT)
  const worktree = present(options.worktreePath) || present(env.QA_WDIO_WORKTREE)
  if (origin && worktree) return
  throw new WorktreeError('tests must inject WEB_DOSSIER_ROOT and QA_WDIO_WORKTREE')
}

function resolveArgs(options) {
  const env = options.env ?? process.env
  assertVitestInjection(env, options)
  return {
    originRoot: canonical(options.originRoot ?? resolveWebDossierRoot(env)),
    worktreePath: options.worktreePath ?? resolveWdioWorktree(env),
    branch: options.branch ?? WDIO_BRANCH,
  }
}

function reuseResult(worktreePath, originHead) {
  return { worktreePath: canonical(worktreePath), reused: true, originHead }
}

function addedResult(worktreePath, originHead) {
  return { worktreePath: canonical(worktreePath), reused: false, originHead }
}

export function ensureWorktree(options = {}) {
  const { originRoot, worktreePath, branch } = resolveArgs(options)
  if (canonical(worktreePath) === originRoot) {
    throw new WorktreeError(
      `refusing to author on WEB_DOSSIER_ROOT (${originRoot}); worktree path must differ from the origin`,
    )
  }
  const before = originSnapshot(originRoot)
  if (before.branch === branch) {
    throw new WorktreeError('origin HEAD would have to move')
  }
  const existing = existingAt(originRoot, worktreePath)
  if (existing) {
    if (shortBranch(existing.ref) !== branch) {
      throw new WorktreeError(
        `worktree ${worktreePath} is on ${shortBranch(existing.ref) || 'detached'}, expected ${branch}`,
      )
    }
    assertUnmoved(originRoot, before)
    return reuseResult(worktreePath, before.head)
  }
  ensureBaseRef(originRoot)
  addWorktree(originRoot, worktreePath, branch)
  assertUnmoved(originRoot, before)
  return addedResult(worktreePath, originSnapshot(originRoot).head)
}
