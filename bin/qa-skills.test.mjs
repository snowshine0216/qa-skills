import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { spawnSync } from 'child_process'
import { mkdtempSync, mkdirSync, rmSync, existsSync, writeFileSync, readFileSync } from 'fs'
import { tmpdir } from 'os'
import { join, resolve, dirname } from 'path'
import { fileURLToPath } from 'url'
import { BASH_TIMEOUT_MS, SMALL_BINARY_TIMEOUT_MS } from '../test-support/childTimeouts.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const SCRIPT = resolve(__dirname, 'qa-skills')

function runCli(args, env = {}) {
  return spawnSync('bash', [SCRIPT, ...args], {
    timeout: BASH_TIMEOUT_MS,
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
    spawnSync('git', ['init', tmpRoot], { timeout: SMALL_BINARY_TIMEOUT_MS, encoding: 'utf8' })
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
      timeout: BASH_TIMEOUT_MS,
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
  }, 65000)

  it('TC-20: --force deletes matched dirs and reports count', () => {
    const result = runClean(['--older-than', '0d', '--force'])
    expect(result.status).toBe(0)
    expect(result.stdout).toMatch(/Deleted \d+ run/)
    expect(existsSync(join(tmpRoot, 'output', 'defects-analysis', 'PROJ-123'))).toBe(false)
  }, 65000)

  it('TC-21: "Nothing to clean." when output/ does not exist', () => {
    rmSync(join(tmpRoot, 'output'), { recursive: true })
    const result = runClean(['--older-than', '0d'])
    expect(result.status).toBe(0)
    expect(result.stdout.trim()).toBe('Nothing to clean.')
  }, 65000)

  it('TC-22: "Nothing to clean." when all dirs are newer than threshold', () => {
    // Fresh dirs created in beforeEach are 0 seconds old; ask for >30d
    const result = runClean(['--older-than', '30d'])
    expect(result.status).toBe(0)
    expect(result.stdout.trim()).toBe('Nothing to clean.')
  }, 65000)

  it('TC-23: resolves output/ relative to repo root not CWD', () => {
    // Run from a subdirectory, not the repo root
    const subdir = join(tmpRoot, 'some', 'subdir')
    mkdirSync(subdir, { recursive: true })
    const result = runClean(['--older-than', '0d'], subdir)
    expect(result.status).toBe(0)
    // Should still find the output dirs (not "Nothing to clean." due to wrong path)
    expect(result.stdout).toContain('Would delete')
  }, 65000)

  it('TC-24: unknown duration unit exits 1 with error', () => {
    const result = runClean(['--older-than', '30x'])
    expect(result.status).toBe(1)
    const output = result.stderr + result.stdout
    expect(output.toLowerCase()).toMatch(/unknown unit|invalid|usage/)
  }, 65000)

  it('TC-25: week unit (2w) parsed as 14 days', () => {
    // 2w = 14 days; fresh dirs won't match, so "Nothing to clean."
    const result = runClean(['--older-than', '2w'])
    expect(result.status).toBe(0)
    expect(result.stdout.trim()).toBe('Nothing to clean.')
  }, 65000)

  it('TC-27: --older-than and --force forwarded from dispatch', () => {
    const result = spawnSync('bash', [SCRIPT, 'clean', '--older-than', '0d', '--force'], {
      timeout: BASH_TIMEOUT_MS,
      cwd: tmpRoot,
      encoding: 'utf8',
    })
    expect(result.status).toBe(0)
    expect(result.stdout).toMatch(/Deleted/)
  }, 65000)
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
  }, 65000)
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
    spawnSync('git', ['-C', upstream, 'init', '-q', '-b', 'main'], { timeout: SMALL_BINARY_TIMEOUT_MS, encoding: 'utf8' })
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
    spawnSync('chmod', ['+x', join(upstream, 'setup')], { timeout: SMALL_BINARY_TIMEOUT_MS })
    // Add bin/qa-skills to upstream so the clone starts in sync (no divergent history)
    mkdirSync(join(upstream, 'bin'), { recursive: true })
    writeFileSync(join(upstream, 'bin', 'qa-skills'), readFileSync(SCRIPT, 'utf-8'))
    spawnSync('chmod', ['+x', join(upstream, 'bin', 'qa-skills')], { timeout: SMALL_BINARY_TIMEOUT_MS })
    spawnSync('git', ['-C', upstream, 'add', '-A'], { timeout: SMALL_BINARY_TIMEOUT_MS, encoding: 'utf8' })
    spawnSync('git', ['-C', upstream, 'commit', '-q', '-m', 'seed'], {
      timeout: SMALL_BINARY_TIMEOUT_MS,
      encoding: 'utf8',
      env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' },
    })

    // Clone upstream into home — clone already has bin/qa-skills, in sync with upstream
    spawnSync('git', ['clone', '-q', upstream, home], { timeout: SMALL_BINARY_TIMEOUT_MS, encoding: 'utf8' })
  })

  afterEach(() => {
    rmSync(upstream, { recursive: true, force: true })
    rmSync(home, { recursive: true, force: true })
  })

  it('clean tree, no upstream changes: prints "Already up to date"', () => {
    const bin = join(home, 'bin', 'qa-skills')
    const r = spawnSync('bash', [bin, 'update'], {
      timeout: BASH_TIMEOUT_MS,
      cwd: home,
      encoding: 'utf8',
      env: { ...process.env, CI: 'true' },
    })
    expect(r.status).toBe(0)
    expect(r.stdout + r.stderr).toMatch(/Already up to date|Pulling latest changes/)
  }, 65000)

  it('dirty tree, upstream advances unrelated file: edits preserved, pull succeeds', () => {
    const bin = join(home, 'bin', 'qa-skills')
    // Simulate upstream adding a new article
    writeFileSync(join(upstream, 'knowledge', 'domain', 'new-upstream.md'), `---
title: New Upstream
type: domain
tags: [new]
source: "upstream/new"
status: reviewed
created_at: "2026-04-19T00:00:00Z"
updated_at: "2026-04-19T00:00:00Z"
---

# New Upstream
`)
    spawnSync('git', ['-C', upstream, 'add', '-A'], { timeout: SMALL_BINARY_TIMEOUT_MS, encoding: 'utf8' })
    spawnSync('git', ['-C', upstream, 'commit', '-q', '-m', 'add new'], {
      timeout: SMALL_BINARY_TIMEOUT_MS,
      encoding: 'utf8',
      env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' },
    })
    // User locally edits the seed article (uncommitted)
    writeFileSync(join(home, 'knowledge', 'domain', 'seed.md'),
      readFileSync(join(home, 'knowledge', 'domain', 'seed.md'), 'utf-8') + '\nLocal edit.\n')

    const r = spawnSync('bash', [bin, 'update'], {
      timeout: BASH_TIMEOUT_MS,
      cwd: home,
      encoding: 'utf8',
      env: { ...process.env, CI: 'true' },
    })
    expect(r.status).toBe(0)
    // User's edit is preserved
    expect(readFileSync(join(home, 'knowledge', 'domain', 'seed.md'), 'utf-8')).toContain('Local edit.')
    // Upstream's new article was pulled in
    expect(existsSync(join(home, 'knowledge', 'domain', 'new-upstream.md'))).toBe(true)
  }, 73000)

  it('local commits diverge from upstream: prints rebase guidance and exits 1', () => {
    const bin = join(home, 'bin', 'qa-skills')
    // Upstream advances
    writeFileSync(join(upstream, 'knowledge', 'domain', 'up.md'), `---
title: Up
type: domain
tags: [up]
source: "upstream/up"
status: reviewed
created_at: "2026-04-19T00:00:00Z"
updated_at: "2026-04-19T00:00:00Z"
---

# Up
`)
    spawnSync('git', ['-C', upstream, 'add', '-A'], { timeout: SMALL_BINARY_TIMEOUT_MS, encoding: 'utf8' })
    spawnSync('git', ['-C', upstream, 'commit', '-q', '-m', 'up'], {
      timeout: SMALL_BINARY_TIMEOUT_MS,
      encoding: 'utf8',
      env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' },
    })
    // Local commits (user's contribution-in-progress)
    writeFileSync(join(home, 'knowledge', 'domain', 'local.md'), `---
title: Local
type: domain
tags: [local]
source: "local/local"
status: reviewed
created_at: "2026-04-19T00:00:00Z"
updated_at: "2026-04-19T00:00:00Z"
---

# Local
`)
    spawnSync('git', ['-C', home, 'add', '-A'], { timeout: SMALL_BINARY_TIMEOUT_MS, encoding: 'utf8' })
    spawnSync('git', ['-C', home, 'commit', '-q', '-m', 'local'], {
      timeout: SMALL_BINARY_TIMEOUT_MS,
      encoding: 'utf8',
      env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' },
    })

    const r = spawnSync('bash', [bin, 'update'], {
      timeout: BASH_TIMEOUT_MS,
      cwd: home,
      encoding: 'utf8',
      env: { ...process.env, CI: 'true' },
    })
    expect(r.status).toBe(1)
    expect(r.stdout + r.stderr).toMatch(/rebase/)
    expect(r.stdout + r.stderr).toContain('pull --rebase')
  }, 81000)

  it('both sides edit the same article: prints conflict guidance, exits 0', () => {
    const bin = join(home, 'bin', 'qa-skills')
    // Upstream edits seed.md
    writeFileSync(join(upstream, 'knowledge', 'domain', 'seed.md'), `---
title: Seed (upstream change)
type: domain
tags: [seed]
source: "upstream/seed"
status: reviewed
created_at: "2026-04-19T00:00:00Z"
updated_at: "2026-04-19T00:00:00Z"
---

# Seed
Upstream edited.
`)
    spawnSync('git', ['-C', upstream, 'add', '-A'], { timeout: SMALL_BINARY_TIMEOUT_MS, encoding: 'utf8' })
    spawnSync('git', ['-C', upstream, 'commit', '-q', '-m', 'edit seed'], {
      timeout: SMALL_BINARY_TIMEOUT_MS,
      encoding: 'utf8',
      env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' },
    })
    // Local edits the same article (uncommitted)
    writeFileSync(join(home, 'knowledge', 'domain', 'seed.md'), `---
title: Seed (local change)
type: domain
tags: [seed]
source: "upstream/seed"
status: reviewed
created_at: "2026-04-19T00:00:00Z"
updated_at: "2026-04-19T00:00:00Z"
---

# Seed
Locally edited.
`)

    const r = spawnSync('bash', [bin, 'update'], {
      timeout: BASH_TIMEOUT_MS,
      cwd: home,
      encoding: 'utf8',
      env: { ...process.env, CI: 'true' },
    })
    expect(r.status).toBe(0)
    expect(r.stdout + r.stderr).toMatch(/conflict/i)
    expect(r.stdout + r.stderr).toContain('stash drop')
    // Conflict markers present in the file
    const seed = readFileSync(join(home, 'knowledge', 'domain', 'seed.md'), 'utf-8')
    expect(seed).toMatch(/<<<<<<< /)
    expect(seed).toMatch(/>>>>>>> /)
  }, 73000)
})

// ── qa-skills snooze ─────────────────────────────────────────────────────────
describe('qa-skills snooze', () => {
  let home
  beforeEach(() => { home = mkdtempSync(join(tmpdir(), 'qa-skills-snooze-')) })
  afterEach(() => rmSync(home, { recursive: true, force: true }))

  const snooze = (...args) => runCli(['snooze', ...args], { QA_SKILLS_HOME: home, QA_SKILLS_QUIET: '1' })
  const today = () => new Date().toLocaleDateString('en-CA')

  it('writes today\'s date for upgrade and knowledge', () => {
    expect(snooze('upgrade').status).toBe(0)
    expect(snooze('knowledge').status).toBe(0)
    expect(readFileSync(join(home, '.snooze-upgrade'), 'utf8').trim()).toBe(today())
    expect(readFileSync(join(home, '.snooze-knowledge'), 'utf8').trim()).toBe(today())
  }, 130000)

  it('rejects an unknown topic with exit 1 and writes nothing', () => {
    const r = snooze('everything')
    expect(r.status).toBe(1)
    expect(existsSync(join(home, '.snooze-everything'))).toBe(false)
  }, 70000)
})

// ── qa-skills merge / release ────────────────────────────────────────────────
describe('qa-skills merge / release (argument handling)', () => {
  it('merge without a PR number exits 1 with usage', () => {
    const r = runCli(['merge'], { QA_SKILLS_QUIET: '1' })
    expect(r.status).toBe(1)
    expect(r.stderr).toMatch(/Usage: qa-skills merge <pr-number>/)
  }, 70000)

  it('merge rejects a non-numeric PR', () => {
    const r = runCli(['merge', '12; rm -rf /'], { QA_SKILLS_QUIET: '1' })
    expect(r.status).toBe(1)
  }, 70000)

  it('help lists merge and release', () => {
    const r = runCli([], { QA_SKILLS_QUIET: '1' })
    expect(r.stdout).toMatch(/merge <pr>/)
    expect(r.stdout).toMatch(/release \[--dry-run\]/)
  }, 70000)
})

describe('qa-skills release exit status', () => {
  it('propagates a non-zero exit from the release CLI (no node on PATH)', () => {
    const r = runCli(['release', '--dry-run'], { QA_SKILLS_QUIET: '1', PATH: '/usr/bin:/bin' })
    expect(r.status).toBe(1)
    expect(r.stderr).toMatch(/node is required/)
  }, 70000)
})
