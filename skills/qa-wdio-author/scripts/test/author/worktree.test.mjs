import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { existsSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadContractFixture } from '../contract/loadFixture.mjs'
import {
  resolveWebDossierRoot,
  resolveWdioWorktree,
} from '../../lib/author/paths.mjs'
import { ensureWorktree, WorktreeError } from '../../lib/author/ensureWorktree.mjs'
import {
  createGitOrigin,
  git,
  listedWorktrees,
  snapshotOrigin,
} from './fixtures/gitOrigin.mjs'

const LIVE_WEB_DOSSIER = '/Users/xuyin/Documents/Repository/web-dossier'
const GROK_WDIO_WORKTREE = '/Users/xuyin/.grok/worktrees/web-dossier/BCED-5250-item-info-description'
const TRACER_BRANCH = 'BCED-5250-item-info-description'
const HERE = dirname(fileURLToPath(import.meta.url))
const ENSURE_SRC = readFileSync(join(HERE, '../../lib/author/ensureWorktree.mjs'), 'utf8')
const PATHS_SRC = readFileSync(join(HERE, '../../lib/author/paths.mjs'), 'utf8')
const CONTRACT = loadContractFixture('tc-shape')

const envFor = ({ originRoot, worktreePath }) => Object.freeze({
  VITEST: 'true',
  WEB_DOSSIER_ROOT: originRoot,
  QA_WDIO_WORKTREE: worktreePath,
})

function ensureFromContract(fixture, extras = {}) {
  return ensureWorktree({
    originRoot: fixture.originRoot,
    worktreePath: fixture.worktreePath,
    branch: CONTRACT.head,
    base: CONTRACT.base,
    env: envFor(fixture),
    ...extras,
  })
}

describe('ensureWorktree contract inputs', () => {
  let fixture

  beforeEach(() => {
    fixture = createGitOrigin()
  })

  afterEach(() => {
    rmSync(fixture.sandbox, { recursive: true, force: true })
  })

  it('takes origin, worktree, branch, and base from contract plus injected env', () => {
    const before = snapshotOrigin(fixture.originRoot)
    const result = ensureFromContract(fixture)

    expect(result.reused).toBe(false)
    expect(git(fixture.worktreePath, 'branch', '--show-current')).toBe(CONTRACT.head)
    expect(git(fixture.worktreePath, 'branch', '--show-current')).not.toBe(TRACER_BRANCH)
    expect(snapshotOrigin(fixture.originRoot)).toEqual(before)
    expect(snapshotOrigin(fixture.originRoot).branch).toBe('m2021')
  })

  it('does not use WDIO_BRANCH or hardcoded Documents/grok authoring paths', () => {
    expect(ENSURE_SRC).not.toMatch(/WDIO_BRANCH/)
    expect(ENSURE_SRC).not.toContain(TRACER_BRANCH)
    expect(ENSURE_SRC).not.toContain(LIVE_WEB_DOSSIER)
    expect(ENSURE_SRC).not.toContain('/Users/xuyin/.grok/worktrees')
    expect(ENSURE_SRC).not.toMatch(/origin\/m2021/)
    expect(PATHS_SRC).not.toMatch(/resolveWebDossierRoot[\s\S]*DEFAULT_WEB_DOSSIER_ROOT/)
    expect(PATHS_SRC).not.toMatch(/resolveWdioWorktree[\s\S]*DEFAULT_WDIO_WORKTREE/)
    expect(resolveWebDossierRoot({})).not.toBe(LIVE_WEB_DOSSIER)
    expect(resolveWdioWorktree({})).not.toBe(GROK_WDIO_WORKTREE)
    expect(resolveWebDossierRoot({})).toBe('')
    expect(resolveWdioWorktree({})).toBe('')
    expect(resolveWebDossierRoot({ WEB_DOSSIER_ROOT: '/tmp/origin' })).toBe('/tmp/origin')
    expect(resolveWdioWorktree({ QA_WDIO_WORKTREE: '/tmp/wt' })).toBe('/tmp/wt')
  })

  it('adds a worktree on contract.head from origin/base without moving origin HEAD', () => {
    const before = snapshotOrigin(fixture.originRoot)
    expect(before.branch).toBe('m2021')
    expect(before.head).toBe(fixture.head)

    const result = ensureWorktree({
      env: envFor(fixture),
      branch: CONTRACT.head,
      base: CONTRACT.base,
    })

    expect(result.reused).toBe(false)
    expect(result.originHead).toBe(before.head)
    expect(existsSync(fixture.worktreePath)).toBe(true)
    expect(result.worktreePath).toBe(realpathSync(fixture.worktreePath))
    expect(git(fixture.worktreePath, 'branch', '--show-current')).toBe(
      'codex/bcin-9122-report-sql-view',
    )
    expect(git(fixture.worktreePath, 'rev-parse', 'HEAD')).toBe(
      git(fixture.originRoot, 'rev-parse', 'refs/remotes/origin/m2021'),
    )
    expect(snapshotOrigin(fixture.originRoot)).toEqual(before)
  })

  it('reuses an existing worktree already on contract.head', () => {
    const first = ensureFromContract(fixture)
    const before = snapshotOrigin(fixture.originRoot)
    const listedAfterAdd = listedWorktrees(fixture.originRoot)

    const second = ensureFromContract(fixture)

    expect(first.reused).toBe(false)
    expect(second.reused).toBe(true)
    expect(second.worktreePath).toBe(first.worktreePath)
    expect(second.originHead).toBe(before.head)
    expect(git(fixture.worktreePath, 'branch', '--show-current')).toBe(CONTRACT.head)
    expect(snapshotOrigin(fixture.originRoot)).toEqual(before)
    expect(listedWorktrees(fixture.originRoot)).toEqual(listedAfterAdd)
  })

  it('throws WorktreeError when the path already exists on another branch', () => {
    git(
      fixture.originRoot,
      'worktree', 'add', '-q', '-b', 'other-head', fixture.worktreePath, 'origin/m2021',
    )
    const before = snapshotOrigin(fixture.originRoot)

    expect(() => ensureFromContract(fixture)).toThrow(WorktreeError)
    expect(() => ensureFromContract(fixture)).toThrow(/other-head|expected/)
    expect(snapshotOrigin(fixture.originRoot)).toEqual(before)
    expect(git(fixture.worktreePath, 'branch', '--show-current')).toBe('other-head')
  })

  it('refuses when the worktree path equals the origin checkout', () => {
    const before = snapshotOrigin(fixture.originRoot)
    expect(() => ensureWorktree({
      originRoot: fixture.originRoot,
      worktreePath: fixture.originRoot,
      branch: CONTRACT.head,
      base: CONTRACT.base,
      env: envFor({ originRoot: fixture.originRoot, worktreePath: fixture.originRoot }),
    })).toThrow(WorktreeError)
    expect(snapshotOrigin(fixture.originRoot)).toEqual(before)
    expect(listedWorktrees(fixture.originRoot)).toHaveLength(1)
  })

  it('throws WorktreeError when VITEST is set and worktree env is blank', () => {
    expect(() => ensureWorktree({
      env: { VITEST: 'true' },
      branch: CONTRACT.head,
      base: CONTRACT.base,
    })).toThrow(WorktreeError)
    expect(() => ensureWorktree({
      env: { VITEST: 'true' },
      branch: CONTRACT.head,
      base: CONTRACT.base,
    })).toThrow(/WEB_DOSSIER_ROOT|QA_WDIO_WORKTREE/)
    expect(() => ensureWorktree({
      env: { VITEST: 'true', WEB_DOSSIER_ROOT: fixture.originRoot },
      branch: CONTRACT.head,
      base: CONTRACT.base,
    })).toThrow(WorktreeError)
  })

  it('throws WorktreeError when branch or base is missing', () => {
    expect(() => ensureWorktree({
      env: envFor(fixture),
      base: CONTRACT.base,
    })).toThrow(WorktreeError)
    expect(() => ensureWorktree({
      env: envFor(fixture),
      branch: CONTRACT.head,
    })).toThrow(WorktreeError)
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
    expect(() => ensureFromContract(fixture)).toThrow()
    expect(existsSync(fixture.worktreePath)).toBe(false)
    expect(listedWorktrees(fixture.originRoot)).toHaveLength(1)
    expect(snapshotOrigin(fixture.originRoot)).toEqual(before)
    expect(ENSURE_SRC).toMatch(/'worktree', 'remove'/)
  })
})
