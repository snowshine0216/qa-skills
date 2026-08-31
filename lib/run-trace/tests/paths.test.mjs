// Main-worktree-root resolution — the fix for gap 0b (the worktree strand).
//
// These are integration tests at a real I/O boundary: they build an actual git
// repository and an actual linked worktree with `git worktree add`, because the
// bug being fixed is precisely a git-plumbing detail. A mocked git would test
// the mock. Per CLAUDE.md, mocking is reserved for boundaries that cannot be
// driven with real temp state — this one can.
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, readFileSync, realpathSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { resolveMainRepoRoot } from '../paths.mjs'

// macOS hands back /var/... from mkdtemp but /private/var/... from git. The
// resolver canonicalizes through realpath precisely so those never diverge;
// the sandbox is canonicalized here for the same reason.
function tempRoot(prefix) {
  return realpathSync(mkdtempSync(join(tmpdir(), prefix)))
}

// MEASURED, not guessed. An instrumented probe timed every `git` child these tests
// start: 901ms max IDLE and 1494ms max under SIX concurrent full-suite runs across
// 382 samples (p99 1266ms) — about 2x amplification, NOT the 13.4x a node startup
// took in the same run. 4000 is 2.7x that worst case, so it catches a WEDGED git
// and never a merely slow one. Derivation:
// docs/handoffs/2026-07-30-unbounded-exec-bounds.md.
const GIT_TIMEOUT_MS = 4000

function git(cwd, ...args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', timeout: GIT_TIMEOUT_MS }).trim()
}

describe('resolveMainRepoRoot', () => {
  let sandbox
  let mainRoot
  let linkedWorktree
  let nested

  beforeAll(() => {
    sandbox = tempRoot('run-trace-paths-')
    mainRoot = join(sandbox, 'main')
    mkdirSync(mainRoot)
    git(mainRoot, 'init', '-q', '-b', 'main')
    git(mainRoot, 'config', 'user.email', 'test@example.com')
    git(mainRoot, 'config', 'user.name', 'Test')
    writeFileSync(join(mainRoot, 'VERSION'), '0.0.1\n')
    git(mainRoot, 'add', '-A')
    git(mainRoot, 'commit', '-qm', 'init')

    linkedWorktree = join(sandbox, 'wt')
    git(mainRoot, 'worktree', 'add', '-q', '-b', 'feature', linkedWorktree)

    nested = join(linkedWorktree, 'skills', 'qa-plan-orchestrator', 'scripts')
    mkdirSync(nested, { recursive: true })
  })

  afterAll(() => {
    rmSync(sandbox, { recursive: true, force: true })
  })

  it('resolves the main root from the main checkout', () => {
    expect(resolveMainRepoRoot({ cwd: mainRoot, env: {} })).toBe(mainRoot)
  })

  it('resolves the MAIN root — not the worktree root — from inside a linked worktree', () => {
    expect(resolveMainRepoRoot({ cwd: linkedWorktree, env: {} })).toBe(mainRoot)
    expect(resolveMainRepoRoot({ cwd: linkedWorktree, env: {} })).not.toBe(linkedWorktree)
  })

  it('resolves the main root from a deep subdirectory of a linked worktree', () => {
    expect(resolveMainRepoRoot({ cwd: nested, env: {} })).toBe(mainRoot)
  })

  it('proves plain --git-common-dir would NOT have worked: it is relative from the main checkout', () => {
    // This is the trap the plan calls out. Without --path-format=absolute the
    // main checkout answers the literal string '.git', whose dirname is '.',
    // which resolves against cwd — silently correct in the main checkout and
    // silently wrong everywhere else.
    expect(git(mainRoot, 'rev-parse', '--git-common-dir')).toBe('.git')
    expect(git(mainRoot, 'rev-parse', '--path-format=absolute', '--git-common-dir'))
      .toBe(join(mainRoot, '.git'))
  })

  it('honours an explicit absolute override', () => {
    const override = join(sandbox, 'override')
    mkdirSync(override, { recursive: true })
    expect(resolveMainRepoRoot({ cwd: nested, env: { QA_SKILLS_MAIN_ROOT: override } })).toBe(override)
  })

  it('ignores a relative override rather than stranding runs per-cwd', () => {
    expect(resolveMainRepoRoot({ cwd: mainRoot, env: { QA_SKILLS_MAIN_ROOT: 'output' } })).toBe(mainRoot)
  })

  describe('filesystem fallback (git unavailable)', () => {
    const noGit = () => { throw new Error('git not found') }

    it('walks up to a .git DIRECTORY in the main worktree', () => {
      const deep = join(mainRoot, 'a', 'b', 'c')
      mkdirSync(deep, { recursive: true })
      expect(resolveMainRepoRoot({ cwd: deep, env: {}, runGit: noGit })).toBe(mainRoot)
    })

    it('walks up to a .git FILE in a linked worktree and follows its gitdir to the main root', () => {
      const dotGit = readFileSync(join(linkedWorktree, '.git'), 'utf8')
      expect(dotGit.startsWith('gitdir:')).toBe(true)
      expect(resolveMainRepoRoot({ cwd: nested, env: {}, runGit: noGit })).toBe(mainRoot)
    })

    it('throws a named error when there is no repository above cwd', () => {
      const orphan = tempRoot('run-trace-orphan-')
      try {
        expect(() => resolveMainRepoRoot({ cwd: orphan, env: {}, runGit: noGit }))
          .toThrow(/MAIN_ROOT_UNRESOLVED/)
      } finally {
        rmSync(orphan, { recursive: true, force: true })
      }
    })
  })

  it('always returns an absolute path', () => {
    expect(resolve(resolveMainRepoRoot({ cwd: nested, env: {} }))).toBe(resolveMainRepoRoot({ cwd: nested, env: {} }))
  })

  it('git and the filesystem fallback agree on one canonical root — two spellings would be two output trees', () => {
    const viaGit = resolveMainRepoRoot({ cwd: nested, env: {} })
    const viaFs = resolveMainRepoRoot({ cwd: nested, env: {}, runGit: () => { throw new Error('git not found') } })
    expect(viaGit).toBe(viaFs)
    expect(viaGit).toBe(mainRoot)
  })

  it('resolves a Codex-spelled linked worktree to the main root without lookup', () => {
    mkdirSync(join(sandbox, '.codex', 'worktrees', 'cd27'), { recursive: true })
    const codexWorktree = join(sandbox, '.codex', 'worktrees', 'cd27', 'qa-skills')
    git(mainRoot, 'worktree', 'add', '-q', '-b', 'codex-wt', codexWorktree)
    expect(resolveMainRepoRoot({
      cwd: codexWorktree,
      env: {},
      lookupManagedSourceRepo: () => undefined,
    })).toBe(mainRoot)
  })
})

describe('resolveMainRepoRoot from a standalone managed clone', () => {
  let sandbox
  let primary
  let clone
  let override

  beforeAll(() => {
    sandbox = tempRoot('run-trace-managed-')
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

    override = join(sandbox, 'override')
    mkdirSync(override)
  }, 45000)

  afterAll(() => {
    rmSync(sandbox, { recursive: true, force: true })
  })

  const lookupPrimary = path => (path === clone ? primary : undefined)
  const noLookup = () => undefined
  const noGit = () => { throw new Error('git not found') }

  it('proves git-common-dir on a standalone clone answers the clone, not the primary', () => {
    expect(git(clone, 'rev-parse', '--path-format=absolute', '--git-common-dir')).toBe(join(clone, '.git'))
  })

  it('resolves a standalone Grok clone to the injected source_repo', () => {
    expect(resolveMainRepoRoot({ cwd: clone, env: {}, lookupManagedSourceRepo: lookupPrimary })).toBe(primary)
  })

  it('resolves via the filesystem fallback when git is unavailable', () => {
    expect(resolveMainRepoRoot({
      cwd: join(clone, 'nested'),
      env: {},
      runGit: noGit,
      lookupManagedSourceRepo: lookupPrimary,
    })).toBe(primary)
  })

  it('throws MAIN_ROOT_MANAGED_CHECKOUT when the managed clone has no source', () => {
    expect(() => resolveMainRepoRoot({ cwd: clone, env: {}, lookupManagedSourceRepo: noLookup }))
      .toThrow(/MAIN_ROOT_MANAGED_CHECKOUT/)
    expect(() => resolveMainRepoRoot({ cwd: clone, env: {}, lookupManagedSourceRepo: noLookup }))
      .toThrow(clone)
    expect(() => resolveMainRepoRoot({ cwd: clone, env: {}, lookupManagedSourceRepo: noLookup }))
      .toThrow(/QA_SKILLS_MAIN_ROOT/)
  })

  it('honours an explicit absolute override from a managed cwd', () => {
    expect(resolveMainRepoRoot({
      cwd: clone,
      env: { QA_SKILLS_MAIN_ROOT: override },
      lookupManagedSourceRepo: noLookup,
    })).toBe(override)
  })

  it('allows QA_SKILLS_MAIN_ROOT to point at a managed path', () => {
    expect(resolveMainRepoRoot({
      cwd: primary,
      env: { QA_SKILLS_MAIN_ROOT: clone },
      lookupManagedSourceRepo: noLookup,
    })).toBe(clone)
  })

  it('keeps a symlink-relocated clone managed when realpath drops the marker', () => {
    const relocated = join(sandbox, 'relocated-clone')
    mkdirSync(relocated)
    git(relocated, 'init', '-q', '-b', 'main')
    git(relocated, 'config', 'user.email', 'test@example.com')
    git(relocated, 'config', 'user.name', 'Test')
    writeFileSync(join(relocated, 'VERSION'), '0.0.1\n')
    git(relocated, 'add', '-A')
    git(relocated, 'commit', '-qm', 'relocated')
    const alias = join(sandbox, '.grok', 'worktrees', 'repo', 'alias')
    symlinkSync(relocated, alias)
    expect(() => resolveMainRepoRoot({ cwd: alias, env: {}, lookupManagedSourceRepo: noLookup }))
      .toThrow(/MAIN_ROOT_MANAGED_CHECKOUT/)
    expect(resolveMainRepoRoot({
      cwd: alias,
      env: {},
      lookupManagedSourceRepo: path => (path === alias ? primary : undefined),
    })).toBe(primary)
  })

  it('rejects a relative source_repo instead of treating the clone as primary', () => {
    expect(() => resolveMainRepoRoot({
      cwd: clone,
      env: {},
      lookupManagedSourceRepo: () => '.',
    })).toThrow(/MAIN_ROOT_MANAGED_CHECKOUT/)
  })
})
