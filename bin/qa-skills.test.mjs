import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { spawnSync } from 'child_process'
import { mkdtempSync, mkdirSync, rmSync, existsSync, writeFileSync, readFileSync } from 'fs'
import { tmpdir } from 'os'
import { join, resolve, dirname } from 'path'
import { fileURLToPath } from 'url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const SCRIPT = resolve(__dirname, 'qa-skills')

function runCli(args, env = {}) {
  return spawnSync('bash', [SCRIPT, ...args], {
    env: { ...process.env, ...env },
    encoding: 'utf8',
  })
}

// ── qa-skills clean ───────────────────────────────────────────────────────────
// We test _clean by invoking `qa-skills clean` from a temp dir that has an
// output/ subtree with known mtime. Since we can't control mtime of fresh dirs,
// we use --older-than 0d (matches everything created >= 0 days ago) for most
// dry-run and --force tests.

describe('qa-skills clean', () => {
  let tmpRoot

  beforeEach(() => {
    tmpRoot = mkdtempSync(join(tmpdir(), 'qa-skills-clean-test-'))
    // Create a fake git repo so REPO_ROOT resolves
    spawnSync('git', ['init', tmpRoot], { encoding: 'utf8' })
    // Create output/ with skill/run structure
    mkdirSync(join(tmpRoot, 'output', 'defects-analysis', 'PROJ-123'), { recursive: true })
    mkdirSync(join(tmpRoot, 'output', 'qa-summary', 'release_old'), { recursive: true })
    // Write a dummy file so the dir has content
    writeFileSync(join(tmpRoot, 'output', 'defects-analysis', 'PROJ-123', 'result.json'), '{}')
  })

  afterEach(() => {
    rmSync(tmpRoot, { recursive: true, force: true })
  })

  function runClean(args, cwd = tmpRoot) {
    return spawnSync('bash', [SCRIPT, 'clean', ...args], {
      cwd,
      encoding: 'utf8',
      env: { ...process.env, CI: 'true' },
    })
  }

  it('TC-19: dry-run default shows "Would delete" and does not delete files', () => {
    const result = runClean(['--older-than', '0d'])
    expect(result.status).toBe(0)
    expect(result.stdout).toContain('Would delete')
    expect(result.stdout).toContain('--force')
    // Files still exist
    expect(existsSync(join(tmpRoot, 'output', 'defects-analysis', 'PROJ-123'))).toBe(true)
  })

  it('TC-20: --force deletes matched dirs and reports count', () => {
    const result = runClean(['--older-than', '0d', '--force'])
    expect(result.status).toBe(0)
    expect(result.stdout).toMatch(/Deleted \d+ run/)
    expect(existsSync(join(tmpRoot, 'output', 'defects-analysis', 'PROJ-123'))).toBe(false)
  })

  it('TC-21: "Nothing to clean." when output/ does not exist', () => {
    rmSync(join(tmpRoot, 'output'), { recursive: true })
    const result = runClean(['--older-than', '0d'])
    expect(result.status).toBe(0)
    expect(result.stdout.trim()).toBe('Nothing to clean.')
  })

  it('TC-22: "Nothing to clean." when all dirs are newer than threshold', () => {
    // Fresh dirs created in beforeEach are 0 seconds old; ask for >30d
    const result = runClean(['--older-than', '30d'])
    expect(result.status).toBe(0)
    expect(result.stdout.trim()).toBe('Nothing to clean.')
  })

  it('TC-23: resolves output/ relative to repo root not CWD', () => {
    // Run from a subdirectory, not the repo root
    const subdir = join(tmpRoot, 'some', 'subdir')
    mkdirSync(subdir, { recursive: true })
    const result = runClean(['--older-than', '0d'], subdir)
    expect(result.status).toBe(0)
    // Should still find the output dirs (not "Nothing to clean." due to wrong path)
    expect(result.stdout).toContain('Would delete')
  })

  it('TC-24: unknown duration unit exits 1 with error', () => {
    const result = runClean(['--older-than', '30x'])
    expect(result.status).toBe(1)
    const output = result.stderr + result.stdout
    expect(output.toLowerCase()).toMatch(/unknown unit|invalid|usage/)
  })

  it('TC-25: week unit (2w) parsed as 14 days', () => {
    // 2w = 14 days; fresh dirs won't match, so "Nothing to clean."
    const result = runClean(['--older-than', '2w'])
    expect(result.status).toBe(0)
    expect(result.stdout.trim()).toBe('Nothing to clean.')
  })

  it('TC-27: --older-than and --force forwarded from dispatch', () => {
    const result = spawnSync('bash', [SCRIPT, 'clean', '--older-than', '0d', '--force'], {
      cwd: tmpRoot,
      encoding: 'utf8',
    })
    expect(result.status).toBe(0)
    expect(result.stdout).toMatch(/Deleted/)
  })
})

// ── qa-skills doctor --offline ────────────────────────────────────────────────
describe('qa-skills doctor --offline', () => {
  it('TC-12/13: --offline skips network checks, binary checks still run', () => {
    const result = runCli(['doctor', '--offline'])
    // Binary checks (nvm, node, uv) still present
    expect(result.stdout).toMatch(/nvm|node/)
    // No [OK]/[FAIL] for Jira, Feishu, Confluence (network checks skipped)
    expect(result.stdout).not.toContain('[OK] Jira')
    expect(result.stdout).not.toContain('[FAIL] Jira')
    expect(result.stdout).not.toContain('[OK] Feishu')
    expect(result.stdout).not.toContain('[FAIL] Feishu')
  })
})

// ── qa-skills update — basic invocation guard ─────────────────────────────────
describe('qa-skills update', () => {
  it('TC-09: exits 1 with message when working tree is dirty', () => {
    // Run update from a temp non-git dir so git status detects changes
    const tmpDir = mkdtempSync(join(tmpdir(), 'qa-skills-update-test-'))
    spawnSync('git', ['init', tmpDir], { encoding: 'utf8' })
    spawnSync('git', ['-C', tmpDir, 'commit', '--allow-empty', '-m', 'init'], { encoding: 'utf8' })
    writeFileSync(join(tmpDir, 'dirty.txt'), 'change')

    const result = spawnSync('bash', [SCRIPT, 'update'], {
      cwd: tmpDir,
      encoding: 'utf8',
    })

    rmSync(tmpDir, { recursive: true, force: true })

    expect(result.status).toBe(1)
    const output = result.stdout + result.stderr
    expect(output.toLowerCase()).toMatch(/uncommitted|dirty|changes/)
  })
})

// ── qa-skills update (clone-based) ───────────────────────────────────────────
// Tests that set up an upstream git repo + a clone, then copy bin/qa-skills
// into the clone so SCRIPT_DIR resolves to the clone's directory.
describe('qa-skills update (clone-based)', () => {
  let upstream, home

  beforeEach(() => {
    upstream = mkdtempSync(join(tmpdir(), 'qa-skills-upstream-'))
    home = mkdtempSync(join(tmpdir(), 'qa-skills-home-'))

    // Build minimal upstream with a VERSION file, a seed article, and a setup script
    spawnSync('git', ['-C', upstream, 'init', '-q', '-b', 'main'], { encoding: 'utf8' })
    writeFileSync(join(upstream, 'VERSION'), '0.1.0\n')
    mkdirSync(join(upstream, 'knowledge', 'domain'), { recursive: true })
    writeFileSync(join(upstream, 'knowledge', 'domain', 'seed.md'), `---
title: Seed
type: domain
tags: [seed]
source: "upstream/seed"
status: reviewed
created_at: "2026-04-19T00:00:00Z"
updated_at: "2026-04-19T00:00:00Z"
---

# Seed
Upstream content.
`)
    writeFileSync(join(upstream, 'setup'), '#!/usr/bin/env bash\nexit 0\n')
    spawnSync('chmod', ['+x', join(upstream, 'setup')])
    spawnSync('git', ['-C', upstream, 'add', '-A'], { encoding: 'utf8' })
    spawnSync('git', ['-C', upstream, 'commit', '-q', '-m', 'seed'], {
      encoding: 'utf8',
      env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' },
    })

    // Clone upstream into home
    spawnSync('git', ['clone', '-q', upstream, home], { encoding: 'utf8' })

    // Copy the real bin/qa-skills into the clone so SCRIPT_DIR → home, then commit it
    mkdirSync(join(home, 'bin'), { recursive: true })
    writeFileSync(join(home, 'bin', 'qa-skills'), readFileSync(SCRIPT, 'utf-8'))
    spawnSync('chmod', ['+x', join(home, 'bin', 'qa-skills')])
    spawnSync('git', ['-C', home, 'add', 'bin/qa-skills'], { encoding: 'utf8' })
    spawnSync('git', ['-C', home, 'commit', '-q', '-m', 'add qa-skills'], {
      encoding: 'utf8',
      env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' },
    })
  })

  afterEach(() => {
    rmSync(upstream, { recursive: true, force: true })
    rmSync(home, { recursive: true, force: true })
  })

  it('clean tree, no upstream changes: prints "Already up to date"', () => {
    const bin = join(home, 'bin', 'qa-skills')
    const r = spawnSync('bash', [bin, 'update'], {
      cwd: home,
      encoding: 'utf8',
      env: { ...process.env, CI: 'true' },
    })
    expect(r.status).toBe(0)
    expect(r.stdout + r.stderr).toMatch(/Already up to date|Pulling latest changes/)
  })
})
