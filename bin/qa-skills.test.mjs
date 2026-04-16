import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { spawnSync } from 'child_process'
import { mkdtempSync, mkdirSync, rmSync, existsSync, writeFileSync } from 'fs'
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
