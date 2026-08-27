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
import { mkdtempSync, realpathSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, dirname, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnResilient } from '../../../../../test-support/spawnResilient.mjs'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'

const SKILL_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const SCRIPT_ABS = join(SKILL_ROOT, 'scripts', 'lib', 'fixtureGeneration', 'generateFixture.mjs')
// A test's budget must clear its spawn sum by SETUP_HEADROOM_MS, or it has nothing
// left for its own fixture writes — lib/spawnBudget/rule.mjs enforces that, and
// `TWO_SPAWN_BUDGET_MS` alone left exactly zero.
const SETUP_HEADROOM_MS = 5000
const TWO_SPAWN_BUDGET_MS = NODE_TIMEOUT_MS * 2 + SETUP_HEADROOM_MS

const dirs = []
const tempDir = (prefix) => {
  const d = mkdtempSync(join(tmpdir(), prefix))
  dirs.push(d)
  return d
}
afterEach(() => { while (dirs.length) rmSync(dirs.pop(), { recursive: true, force: true }) })

function runNode(scriptPath, args, { cwd = SKILL_ROOT } = {}) {
  return spawnResilient(process.execPath, [scriptPath, ...args], {
    cwd, encoding: 'utf8', timeout: NODE_TIMEOUT_MS, env: process.env,
  })
}

describe('generateFixture.mjs — main-guard asymmetry, absolute vs. "relative from a different cwd"', () => {
  it('absolute argv[1]: the guard fires — exit 0, usage on stdout', () => {
    const res = runNode(SCRIPT_ABS, ['--help'])
    expect(res.status).toBe(0)
    expect(res.stdout).toContain('Usage: node scripts/lib/generateFixture.mjs --source-run <path> <ISSUE_KEY>')
  }, TWO_SPAWN_BUDGET_MS)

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
  }, TWO_SPAWN_BUDGET_MS)
})

// These were characterization tests: they PINNED the defect as expected
// behavior rather than fixing it. The guards now route through
// lib/isMainModule.mjs, which compares REAL paths, so each case below asserts
// the repaired behavior — the script must actually run and say something.
// Silence plus exit 0 was the bug.
describe('a symlinked invocation runs instead of silently no-opping', () => {
  it('invoking via a symlink to generateFixture.mjs: guard fires and prints usage', () => {
    const dir = tempDir('genfix-symlink-')
    const linkPath = join(dir, 'generateFixture-via-symlink.mjs')
    symlinkSync(SCRIPT_ABS, linkPath)
    // Sanity: the symlink really does point at a different literal path than
    // its realpath (otherwise this test would prove nothing).
    expect(linkPath).not.toBe(realpathSync(linkPath))

    const res = runNode(linkPath, ['--help'])
    expect(res.status, `stdout:\n${res.stdout}\nstderr:\n${res.stderr}`).toBe(0)
    expect(res.stdout).toContain('Usage: node scripts/lib/generateFixture.mjs')
  }, TWO_SPAWN_BUDGET_MS)

  it('runPhase.mjs\'s resolve()-wrapped guard had the IDENTICAL blind spot, and is fixed the same way', () => {
    const dir = tempDir('runphase-symlink-')
    const runPhaseAbs = join(SKILL_ROOT, 'scripts', 'lib', 'runPhase.mjs')
    const linkPath = join(dir, 'runPhase-via-symlink.mjs')
    symlinkSync(runPhaseAbs, linkPath)

    // Driven with NO arguments deliberately: `phase1` would enter the real
    // phase and block, which is silent for a different reason and so cannot
    // distinguish a fired guard from a skipped one. No args exits 1 with usage
    // the moment main() is entered.
    const res = runNode(linkPath, [])
    expect(res.status, `stdout:\n${res.stdout}\nstderr:\n${res.stderr}`).toBe(1)
    expect(`${res.stdout}${res.stderr}`).toContain('Usage: runPhase.mjs')
  }, TWO_SPAWN_BUDGET_MS)

  // WS0-4b finding 4: the DIRECTORY-symlink shape, not just a file symlink —
  // and the realistic one. run.sh:4 computes
  // `SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"` (logical
  // `pwd`, no `-P`), which PRESERVES a symlinked directory's spelling rather
  // than resolving it; run.sh:170 then sets
  // `PHASE_BIN="${FQPO_RUN_PHASE_BIN:-${SCRIPT_DIR}/lib/runPhase.mjs}"`. So a
  // qa-plan-orchestrator install reached through a symlinked ancestor
  // directory (a symlinked skill checkout, a symlinked `skills/` tree, etc.)
  // feeds `node` an argv[1] that is symlink-spelled while
  // `fileURLToPath(import.meta.url)` still resolves to the realpath — the
  // exact same mismatch as the file-symlink case above, but reachable through
  // an install layout rather than requiring anyone to symlink the script file
  // itself directly.
  it('directory-symlink invocation (the run.sh:4/:170 shape) also runs — this is the realistic trigger', () => {
    const dir = tempDir('runphase-dirsymlink-')
    const realLibDir = join(SKILL_ROOT, 'scripts', 'lib')
    const linkedLibDir = join(dir, 'lib-link')
    symlinkSync(realLibDir, linkedLibDir)
    // Sanity: the symlinked directory itself resolves to a different literal
    // path than its own spelling (otherwise this test would prove nothing).
    expect(linkedLibDir).not.toBe(realpathSync(linkedLibDir))

    const res = runNode(join(linkedLibDir, 'runPhase.mjs'), [])
    expect(res.status, `stdout:\n${res.stdout}\nstderr:\n${res.stderr}`).toBe(1)
    expect(`${res.stdout}${res.stderr}`).toContain('Usage: runPhase.mjs')
  }, TWO_SPAWN_BUDGET_MS)
})

describe('generateFixture.mjs — rejection branch ignores error.code (unconditional process.exit(1))', () => {
  // WS0-4b review finding 2: a source-regex "pin" used to live here — it read
  // SCRIPT_ABS, sliced from the guard header, and asserted
  // `not.toContain('error.code')` / `not.toContain('Number.isFinite')`. It was
  // deleted: it goes VACUOUS under the exact mutation it targets. Rename the
  // guard header (e.g. `fileURLToPath` -> `realpathSync`) and
  // `source.indexOf('if (process.argv[1] && fileURLToPath')` returns -1, so
  // `source.slice(-1)` yields only the file's last character, and both
  // `not.toContain` assertions — the ones actually carrying the claim — pass
  // trivially on that single character while the test still reports green. It
  // would also break under any behavior-preserving move of the guard into a
  // shared helper. A test that goes quiet on the exact change it exists to
  // catch is worse than no test.
  //
  // The underlying observation is real and is recorded here in prose instead:
  // generateFixture.mjs's rejection branch is an unconditional
  // `process.exit(1)` that never inspects `error.code` (unlike runPhase.mjs's
  // `Number.isFinite(error.code) ? error.code : 1` and refine.mjs's analogous
  // translation). The two tests below are the two cases constructible today
  // — a string-coded ENOENT and a plain Error with no `.code` at all — and
  // both already exit 1 through the real CLI. A numeric-`.code` case is not
  // constructible today without fabricating an error inside generateFixture.mjs
  // itself, so that branch is unpinnable behaviorally and is deliberately not
  // covered by a test here.
  it('a real deeper throw (ENOENT, a STRING-coded fs error) still exits exactly 1 — never coerced, never anything else', () => {
    const cwd = tempDir('genfix-enoent-')
    const missingSourceRun = join(cwd, 'does-not-exist')
    const res = runNode(SCRIPT_ABS, ['--source-run', missingSourceRun, 'TEST-1'])
    expect(res.status).toBe(1)
    expect(res.stderr).toContain('ENOENT')
    expect(res.stdout).toBe('')
  }, TWO_SPAWN_BUDGET_MS)

  it('a plain validation Error with NO .code at all also exits exactly 1 (missing required args)', () => {
    const res = runNode(SCRIPT_ABS, [])
    expect(res.status).toBe(1)
    expect(res.stderr).toContain('--source-run and ISSUE_KEY are required')
  }, TWO_SPAWN_BUDGET_MS)
})
