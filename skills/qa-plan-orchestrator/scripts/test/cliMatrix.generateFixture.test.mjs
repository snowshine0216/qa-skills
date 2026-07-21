// WS0-4b: compatibility oracle for generateFixture.mjs's REAL main guard
// (lines 371-379). `generateFixture.test.mjs` already pins --help (exit 0,
// via the generate-fixture.sh wrapper) and one validation error (exit 1,
// missing eval_fixture_provenance, also via the wrapper). Neither is
// duplicated here. This file targets exactly what the brief flagged as
// unverified: the guard's raw-argv[1] asymmetry, and the "ignores
// error.code" rejection branch.
//
// MEASURED DIVERGENCE FROM THE BRIEF'S HYPOTHESIS (reported prominently, per
// instructions): the brief worried that invoking with a RELATIVE argv[1]
// from a different cwd might not match `fileURLToPath(import.meta.url)`,
// silently no-op'ing to exit 0. That does NOT happen for direct `node
// <path>` invocation, however the path is spelled on the command line
// (`./x.mjs`, `sub/../sub/x.mjs`, a bare relative path, even shebang `exec`)
// — Node itself normalizes `process.argv[1]` to an absolute, canonical path
// before user code ever runs, so `resolve(argv[1]) === argv[1]` always holds
// and both guard styles behave identically. The REAL way to trigger the
// silent no-op is invoking through a SYMLINK: `path.resolve()` never
// dereferences symlinks, but Node's ES module loader resolves
// `import.meta.url` to the file's REALPATH — so a symlinked invocation makes
// `fileURLToPath(import.meta.url)` (realpath) diverge from `process.argv[1]`
// (the symlink path, itself already-absolute) no matter which guard style is
// used. Confirmed this is NOT unique to generateFixture.mjs: runPhase.mjs's
// `resolve(argv[1]) === realpath` guard (which the brief describes as the
// "safer" style) exhibits the exact same silent-exit-0-via-symlink behavior,
// because `resolve()` provides no symlink protection either. See the WS0-4b
// report for the full repro transcript.
import { describe, it, expect, afterEach } from 'vitest'
import { spawnSync } from 'node:child_process'
import { readFileSync, mkdtempSync, realpathSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, dirname, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnResilient } from '../../../../test-support/spawnResilient.mjs'

const SKILL_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const SCRIPT_ABS = join(SKILL_ROOT, 'scripts', 'lib', 'generateFixture.mjs')
const PER_SPAWN_TIMEOUT = 10_000

const dirs = []
const tempDir = (prefix) => {
  const d = mkdtempSync(join(tmpdir(), prefix))
  dirs.push(d)
  return d
}
afterEach(() => { while (dirs.length) rmSync(dirs.pop(), { recursive: true, force: true }) })

function runNode(scriptPath, args, { cwd = SKILL_ROOT } = {}) {
  return spawnResilient(process.execPath, [scriptPath, ...args], {
    cwd, encoding: 'utf8', timeout: PER_SPAWN_TIMEOUT, env: process.env,
  })
}

describe('generateFixture.mjs — main-guard asymmetry, absolute vs. "relative from a different cwd"', () => {
  it('absolute argv[1]: the guard fires — exit 0, usage on stdout', () => {
    const res = runNode(SCRIPT_ABS, ['--help'])
    expect(res.status).toBe(0)
    expect(res.stdout).toContain('Usage: node scripts/lib/generateFixture.mjs --source-run <path> <ISSUE_KEY>')
  }, PER_SPAWN_TIMEOUT * 2)

  it('MEASURED (not the brief\'s hypothesis): relative argv[1] from an UNRELATED cwd still fires the guard — exit 0, usage on stdout, because Node itself normalizes process.argv[1] before user code runs', () => {
    // realpathSync matters here: os.tmpdir() (via mkdtempSync) returns a
    // path that may traverse a symlink (e.g. macOS's /var -> /private/var).
    // The CHILD process's actual OS-level cwd (what the module loader
    // resolves a relative main-module path against) is the fully-resolved
    // physical path, not the symlinked spelling — so the relative path must
    // be computed against the realpath, or the child looks for the module
    // in the wrong place entirely (a test-plumbing bug, not a production one).
    const cwd = realpathSync(tempDir('genfix-relcwd-'))
    const relPath = relative(cwd, SCRIPT_ABS)
    const res = runNode(relPath, ['--help'], { cwd })
    expect(res.status, `stdout:\n${res.stdout}\nstderr:\n${res.stderr}`).toBe(0)
    expect(res.stdout).toContain('Usage: node scripts/lib/generateFixture.mjs --source-run <path> <ISSUE_KEY>')
  }, PER_SPAWN_TIMEOUT * 2)
})

describe('generateFixture.mjs — the REAL latent defect: a symlinked invocation silently no-ops', () => {
  it('invoking via a symlink to generateFixture.mjs: guard does NOT fire — exits 0 with ZERO output, not even usage', () => {
    const dir = tempDir('genfix-symlink-')
    const linkPath = join(dir, 'generateFixture-via-symlink.mjs')
    symlinkSync(SCRIPT_ABS, linkPath)
    // Sanity: the symlink really does point at a different literal path than
    // its realpath (otherwise this test would prove nothing).
    expect(linkPath).not.toBe(realpathSync(linkPath))

    const res = runNode(linkPath, ['--help'])
    expect(res.status, `stdout:\n${res.stdout}\nstderr:\n${res.stderr}`).toBe(0)
    expect(res.stdout).toBe('')
    expect(res.stderr).toBe('')
  }, PER_SPAWN_TIMEOUT * 2)

  it('cross-check: runPhase.mjs\'s "safer" resolve()-wrapped guard has the IDENTICAL symlink blind spot (not a generateFixture-specific asymmetry)', () => {
    const dir = tempDir('runphase-symlink-')
    const runPhaseAbs = join(SKILL_ROOT, 'scripts', 'lib', 'runPhase.mjs')
    const linkPath = join(dir, 'runPhase-via-symlink.mjs')
    symlinkSync(runPhaseAbs, linkPath)

    const res = runNode(linkPath, ['phase1', 'TEST-SYMLINK', dir])
    expect(res.status, `stdout:\n${res.stdout}\nstderr:\n${res.stderr}`).toBe(0)
    expect(res.stdout).toBe('')
    expect(res.stderr).toBe('')
  }, PER_SPAWN_TIMEOUT * 2)
})

describe('generateFixture.mjs — rejection branch ignores error.code (unconditional process.exit(1))', () => {
  it('source pin: the rejection handler never references error.code or Number.isFinite (unlike runPhase.mjs/refine.mjs)', () => {
    const source = readFileSync(SCRIPT_ABS, 'utf8')
    const guardBlock = source.slice(source.indexOf('if (process.argv[1] && fileURLToPath'))
    expect(guardBlock).not.toContain('error.code')
    expect(guardBlock).not.toContain('Number.isFinite')
    expect(guardBlock).toContain('process.exit(1)')
  })

  it('a real deeper throw (ENOENT, a STRING-coded fs error) still exits exactly 1 — never coerced, never anything else', () => {
    const cwd = tempDir('genfix-enoent-')
    const missingSourceRun = join(cwd, 'does-not-exist')
    const res = runNode(SCRIPT_ABS, ['--source-run', missingSourceRun, 'TEST-1'])
    expect(res.status).toBe(1)
    expect(res.stderr).toContain('ENOENT')
    expect(res.stdout).toBe('')
  }, PER_SPAWN_TIMEOUT * 2)

  it('a plain validation Error with NO .code at all also exits exactly 1 (missing required args)', () => {
    const res = runNode(SCRIPT_ABS, [])
    expect(res.status).toBe(1)
    expect(res.stderr).toContain('--source-run and ISSUE_KEY are required')
  }, PER_SPAWN_TIMEOUT * 2)
})
