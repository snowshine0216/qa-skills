import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync, realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildOutputPath, buildSkillRunPath, resolveSkillRunDir } from '../output.mjs'

// MEASURED, not guessed. Same bound as lib/run-trace/tests/paths.test.mjs.
const GIT_TIMEOUT_MS = 4000

function tempRoot(prefix) {
  return realpathSync(mkdtempSync(join(tmpdir(), prefix)))
}

function git(cwd, ...args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', timeout: GIT_TIMEOUT_MS }).trim()
}

describe('buildOutputPath', () => {
  it('produces correct path structure', () => {
    const result = buildOutputPath('/home/user/.qa-skills', 'rca', new Date('2026-03-28'))
    expect(result).toBe('/home/user/.qa-skills/output/rca/2026-03-28')
  })

  it('zero-pads month and day', () => {
    const result = buildOutputPath('/base', 'rca', new Date('2026-01-05'))
    expect(result).toBe('/base/output/rca/2026-01-05')
  })

  it('uses today when no date provided', () => {
    const result = buildOutputPath('/base', 'rca')
    expect(result).toMatch(/^\/base\/output\/rca\/\d{4}-\d{2}-\d{2}$/)
  })

  it('is deterministic — same inputs produce same output', () => {
    const date = new Date('2026-03-28')
    const a = buildOutputPath('/base', 'defects-analysis', date)
    const b = buildOutputPath('/base', 'defects-analysis', date)
    expect(a).toBe(b)
  })
})

describe('buildSkillRunPath', () => {
  it('produces correct path structure', () => {
    expect(buildSkillRunPath('/repo', 'rca', 'PROJ-123')).toBe('/repo/output/rca/PROJ-123')
  })

  it('handles hyphenated skill names', () => {
    expect(buildSkillRunPath('/repo', 'single-defects-analysis', 'PROJ-456')).toBe('/repo/output/single-defects-analysis/PROJ-456')
  })

  it('is deterministic', () => {
    const a = buildSkillRunPath('/repo', 'rca', 'PROJ-123')
    const b = buildSkillRunPath('/repo', 'rca', 'PROJ-123')
    expect(a).toBe(b)
  })
})

describe('resolveSkillRunDir', () => {
  let sandbox
  let primary
  let clone

  beforeAll(() => {
    sandbox = tempRoot('output-skill-run-')
    primary = join(sandbox, 'primary')
    mkdirSync(primary)
    git(primary, 'init', '-q', '-b', 'main')
    git(primary, 'config', 'user.email', 'test@example.com')
    git(primary, 'config', 'user.name', 'Test')
    writeFileSync(join(primary, 'VERSION'), '0.0.1\n')
    git(primary, 'add', '-A')
    git(primary, 'commit', '-qm', 'init')

    clone = join(sandbox, '.grok', 'worktrees', 'repo', 'clone')
    mkdirSync(clone, { recursive: true })
    git(clone, 'init', '-q', '-b', 'main')
    git(clone, 'config', 'user.email', 'test@example.com')
    git(clone, 'config', 'user.name', 'Test')
    writeFileSync(join(clone, 'VERSION'), '0.0.1\n')
    git(clone, 'add', '-A')
    git(clone, 'commit', '-qm', 'init')
  }, 45000)

  afterAll(() => {
    rmSync(sandbox, { recursive: true, force: true })
  })

  it('writes under an explicit mainRoot (injected primary)', () => {
    const dir = resolveSkillRunDir('rca', 'X', { mainRoot: primary })
    expect(dir).toBe(join(primary, 'output', 'rca', 'X'))
    expect(existsSync(dir)).toBe(true)
  })

  it('writes <primary>/output/rca/X from a managed cwd + injected lookup', () => {
    const dir = resolveSkillRunDir('rca', 'X', {
      cwd: clone,
      env: {},
      lookupManagedSourceRepo: path => (path === clone ? primary : undefined),
    })
    expect(dir).toBe(join(primary, 'output', 'rca', 'X'))
    expect(existsSync(dir)).toBe(true)
  })

  it('lets an absolute QA_SKILLS_MAIN_ROOT override win', () => {
    const override = join(sandbox, 'override')
    mkdirSync(override)
    const dir = resolveSkillRunDir('rca', 'Y', {
      cwd: clone,
      env: { QA_SKILLS_MAIN_ROOT: override },
      lookupManagedSourceRepo: () => {
        throw new Error('lookup must not run when QA_SKILLS_MAIN_ROOT is set')
      },
    })
    expect(dir).toBe(join(override, 'output', 'rca', 'Y'))
    expect(existsSync(dir)).toBe(true)
  })
})
