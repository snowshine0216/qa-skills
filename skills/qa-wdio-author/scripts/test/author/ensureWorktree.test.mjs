import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { existsSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { WDIO_BRANCH } from '../../lib/plan/authoringTargets.mjs'
import { DEFAULT_WEB_DOSSIER_ROOT } from '../../lib/author/paths.mjs'
import { ensureWorktree, WorktreeError } from '../../lib/author/ensureWorktree.mjs'
import {
  createGitOrigin,
  git,
  listedWorktrees,
  snapshotOrigin,
} from './fixtures/gitOrigin.mjs'

const LIVE_WEB_DOSSIER = '/Users/xuyin/Documents/Repository/web-dossier'
const ENSURE_SRC = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), '../../lib/author/ensureWorktree.mjs'),
  'utf8',
)

const envFor = ({ originRoot, worktreePath }) => Object.freeze({
  WEB_DOSSIER_ROOT: originRoot,
  QA_WDIO_WORKTREE: worktreePath,
})

describe('ensureWorktree', () => {
  let fixture

  beforeEach(() => {
    fixture = createGitOrigin()
  })

  afterEach(() => {
    rmSync(fixture.sandbox, { recursive: true, force: true })
  })

  it('fixture origin is not the live Documents web-dossier', () => {
    expect(fixture.originRoot).not.toBe(LIVE_WEB_DOSSIER)
    expect(fixture.originRoot).not.toBe(DEFAULT_WEB_DOSSIER_ROOT)
    expect(fixture.originRoot.startsWith(`${LIVE_WEB_DOSSIER}/`)).toBe(false)
    expect(fixture.worktreePath.startsWith(LIVE_WEB_DOSSIER)).toBe(false)
    expect(fixture.sandbox.startsWith(LIVE_WEB_DOSSIER)).toBe(false)
  })

  it('adds a WDIO-branch worktree from origin/m2021 without moving origin HEAD', () => {
    const before = snapshotOrigin(fixture.originRoot)
    expect(before.branch).toBe('m2021')
    expect(before.head).toBe(fixture.head)

    const result = ensureWorktree({ env: envFor(fixture) })

    expect(result.reused).toBe(false)
    expect(result.originHead).toBe(before.head)
    expect(existsSync(fixture.worktreePath)).toBe(true)
    expect(result.worktreePath).toBe(realpathSync(fixture.worktreePath))
    expect(git(fixture.worktreePath, 'branch', '--show-current')).toBe(WDIO_BRANCH)
    expect(git(fixture.worktreePath, 'rev-parse', 'HEAD')).toBe(
      git(fixture.originRoot, 'rev-parse', 'refs/remotes/origin/m2021'),
    )
    expect(snapshotOrigin(fixture.originRoot)).toEqual(before)
  })

  it('reuses an existing WDIO worktree and does not add a second one', () => {
    const first = ensureWorktree({
      originRoot: fixture.originRoot,
      worktreePath: fixture.worktreePath,
      branch: WDIO_BRANCH,
    })
    const before = snapshotOrigin(fixture.originRoot)
    const listedAfterAdd = listedWorktrees(fixture.originRoot)

    const second = ensureWorktree({
      originRoot: fixture.originRoot,
      worktreePath: fixture.worktreePath,
      branch: WDIO_BRANCH,
    })

    expect(first.reused).toBe(false)
    expect(second.reused).toBe(true)
    expect(second.worktreePath).toBe(first.worktreePath)
    expect(second.originHead).toBe(before.head)
    expect(snapshotOrigin(fixture.originRoot)).toEqual(before)
    expect(listedWorktrees(fixture.originRoot)).toEqual(listedAfterAdd)
    expect(listedAfterAdd).toHaveLength(2)
  })

  it('refuses when the worktree path equals the origin checkout', () => {
    const before = snapshotOrigin(fixture.originRoot)
    expect(() => ensureWorktree({
      originRoot: fixture.originRoot,
      worktreePath: fixture.originRoot,
      branch: WDIO_BRANCH,
    })).toThrow(WorktreeError)
    expect(() => ensureWorktree({
      env: envFor({ originRoot: fixture.originRoot, worktreePath: fixture.originRoot }),
    })).toThrow(/origin checkout|WEB_DOSSIER_ROOT/)
    expect(snapshotOrigin(fixture.originRoot)).toEqual(before)
    expect(listedWorktrees(fixture.originRoot)).toHaveLength(1)
  })

  it('adds the existing WDIO branch when the worktree path is gone', () => {
    ensureWorktree({ env: envFor(fixture) })
    git(fixture.originRoot, 'worktree', 'remove', '--force', fixture.worktreePath)
    expect(existsSync(fixture.worktreePath)).toBe(false)
    const before = snapshotOrigin(fixture.originRoot)

    const result = ensureWorktree({ env: envFor(fixture) })

    expect(result.reused).toBe(false)
    expect(git(fixture.worktreePath, 'branch', '--show-current')).toBe(WDIO_BRANCH)
    expect(snapshotOrigin(fixture.originRoot)).toEqual(before)
  })

  it('never names git checkout, reset, or switch', () => {
    expect(ENSURE_SRC).not.toMatch(/\b(checkout|reset|switch)\b/)
  })

  it('bounds worktree add and fetch at WORKTREE_ADD_TIMEOUT_MS = 8000', () => {
    expect(ENSURE_SRC).toMatch(/WORKTREE_ADD_TIMEOUT_MS = 8000/)
    expect(ENSURE_SRC).toMatch(/2026-08-24/)
    expect(ENSURE_SRC).toMatch(/18537 files/)
    expect(ENSURE_SRC).toMatch(/2\.083s idle/)
    expect(ENSURE_SRC).toMatch(/origin HEAD unmoved/)
    expect(ENSURE_SRC).toMatch(/~3\.8x that idle sample/)
    expect(ENSURE_SRC).toMatch(/git\([\s\S]*'worktree', 'add'[\s\S]*WORKTREE_ADD_TIMEOUT_MS/)
    expect(ENSURE_SRC).toMatch(/git\([\s\S]*'fetch'[\s\S]*WORKTREE_ADD_TIMEOUT_MS/)
  })

  it('keeps rev-parse, show-ref, and worktree list on GIT_TIMEOUT_MS = 4000', () => {
    expect(ENSURE_SRC).toMatch(/GIT_TIMEOUT_MS = 4000/)
    expect(ENSURE_SRC).toMatch(/timeout = GIT_TIMEOUT_MS/)
    const probeLines = ENSURE_SRC.split('\n').filter((line) =>
      /'rev-parse'|'show-ref'|'worktree', 'list'/.test(line),
    )
    expect(probeLines.length).toBeGreaterThanOrEqual(3)
    for (const line of probeLines) {
      expect(line).not.toContain('WORKTREE_ADD_TIMEOUT_MS')
    }
  })

  it('cleans up a leftover path when worktree add fails', () => {
    mkdirSync(fixture.worktreePath, { recursive: true })
    writeFileSync(join(fixture.worktreePath, 'stuck.txt'), 'leftover\n')
    const before = snapshotOrigin(fixture.originRoot)
    expect(() => ensureWorktree({ env: envFor(fixture) })).toThrow()
    expect(existsSync(fixture.worktreePath)).toBe(false)
    expect(listedWorktrees(fixture.originRoot)).toHaveLength(1)
    expect(snapshotOrigin(fixture.originRoot)).toEqual(before)
    expect(ENSURE_SRC).toMatch(/'worktree', 'remove'/)
  })

  it('throws WorktreeError when VITEST is set and worktree env is blank', () => {
    expect(() => ensureWorktree({ env: { VITEST: 'true' } })).toThrow(WorktreeError)
    expect(() => ensureWorktree({ env: { VITEST: 'true' } })).toThrow(
      /WEB_DOSSIER_ROOT|QA_WDIO_WORKTREE/,
    )
    expect(() => ensureWorktree({
      env: { VITEST: 'true', WEB_DOSSIER_ROOT: fixture.originRoot },
    })).toThrow(WorktreeError)
  })
})
