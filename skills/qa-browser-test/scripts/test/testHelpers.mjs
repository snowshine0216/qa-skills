// The git-repo fixture four qa-browser-test integration suites build, and the one
// place its cost is paid.
//
// WHAT IT USED TO COST. `createStrategyTestRepoFixture` ran the whole build per
// CALL — `git init`, three `git config`, `cp -R` of `bin` and `lib`, `git add .`,
// `git commit`: eight children. Two callers then added their own `cp -R` of a
// `scripts` tree (6.3MB) plus another add/commit on top, from a `beforeEach`, so
// the real figure was up to twelve children PER TEST. Measured with PATH shims
// over git/cp (wall clock on this host is unusable — see
// docs/handoffs/2026-07-30-contention-6x-levers.md), the four files spent 115
// git/cp children on fixture setup for 11 tests.
//
// WHAT IT COSTS NOW. The build runs ONCE per recipe per worker process into a
// template, and each caller gets its own APFS clone of that template: one `cp`
// child per fixture. 115 -> 44.
//
// WHY A CLONE IS THE SAME ISOLATION AS A REBUILD, which is the only thing that
// makes this legitimate. `cp -c` uses clonefile(2), which is copy-on-write at the
// block level: the clone is a SEPARATE directory tree with separate inodes that
// merely shares unmodified blocks with the template. A write to the clone is
// private to the clone — it does not reach the template and cannot reach a
// sibling. `.git` is inside the tree, so index, HEAD, refs and config are cloned
// too and are equally per-fixture. testHelpers.test.mjs proves each of those
// claims against the real filesystem rather than asserting them.
//
// Confirmed cloning rather than falling back, on this host: `cp -c` of a 512MB
// file moved free space by 30MB (noise) where a plain `cp` moved it by 540MB, and
// the same held tmpdir->tmpdir and repo->tmpdir, which are the two directions used
// here. macOS `cp -c` falls back to `copyfile(2)` SILENTLY when the target
// filesystem cannot clone, so on such a host this stays correct and merely stops
// being fast — the isolation argument above does not depend on cloning, only on
// the copy being a separate tree.

import { spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { SMALL_BINARY_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = resolve(SCRIPT_DIR, '../../../..')
// `git add .` walks and indexes the whole template, unlike the short git/chmod
// children in this helper. It took 6426ms under the full-suite load that exposed
// this failure, so 12000ms leaves 1.86x headroom while still bounding a wedged add.
const TEMPLATE_GIT_ADD_TIMEOUT_MS = 12000
// The full suite exhausted the clone's 4000ms small-binary bound. Keep the
// heavier Git clone bounded at 6000ms: the existing 83000ms knowledge-save
// setup allowance plus this 2000ms increase still fits its 85000ms hook budget.
const TEMPLATE_GIT_CLONE_TIMEOUT_MS = 6000

/**
 * Runs a child to completion or throws. Bounded by default.
 *
 * The bound matters here more than at a normal call site: this module is not a
 * `.test.mjs`, so neither spawn gate reads it (`IMPORTED-HELPER`, named in both
 * lib/spawnTimeoutBudget.mjs and lib/spawnBudget/unboundedExec.mjs). Nothing
 * would have failed the build if these stayed unbounded, and `spawnSync` blocks
 * the worker thread, so an unbounded one has no ceiling at all.
 *
 * MEASURED, 60 samples across 6 full template builds at load 8.6 (above this
 * repo's 6x arm): the slowest child of the whole recipe is `git add .` at 1402ms
 * (min 952), the clone is 893ms, and nothing else exceeds 566ms.
 * SMALL_BINARY_TIMEOUT_MS (4000) is 2.85x that worst observation — the same
 * margin its own derivation gives the git/chmod class it was measured from, so
 * this reuses that number rather than inventing a neighbouring one.
 */
export function mustSpawn(cmd, args, opts = {}) {
  const result = spawnSync(cmd, args, { timeout: SMALL_BINARY_TIMEOUT_MS, ...opts })
  if (result.error) throw new Error(`${cmd} ${args.join(' ')}: ${result.error.message}`)
  if (result.signal) throw new Error(`${cmd} ${args.join(' ')} killed by ${result.signal}`)
  if (result.status !== 0) {
    const stderr = result.stderr?.toString().trim() || ''
    throw new Error(`${cmd} ${args.join(' ')} exited ${result.status}${stderr ? ': ' + stderr : ''}`)
  }
  return result
}

// The minimum that satisfies strategy-test-run `begin`.
const BASE_RECIPE = {
  dirs: ['skills/strategy-test/drafts'],
  files: [{ path: 'skills/strategy-test/SKILL.md', content: '# strategy-test\n' }],
  trees: [{ from: 'bin', to: '.' }, { from: 'lib', to: '.' }],
}

// A recipe is DATA, not a callback, so the cache below can key on it directly and
// two call sites that ask for the same tree share one template.
function applyRecipe(root, { dirs = [], files = [], trees = [] }) {
  for (const dir of dirs) mkdirSync(join(root, dir), { recursive: true })
  for (const { path, content } of files) {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), content, 'utf8')
  }
  for (const { from, to } of trees) {
    const dest = join(root, to)
    mkdirSync(dest, { recursive: true })
    mustSpawn('cp', ['-Rpc', join(REPO_ROOT, from), dest])
  }
}

function buildTemplate(recipe) {
  const root = mkdtempSync(join(tmpdir(), 'st-template-'))
  mustSpawn('git', ['init', '-q'], { cwd: root })
  mustSpawn('git', ['config', 'user.email', 't@t'], { cwd: root })
  mustSpawn('git', ['config', 'user.name', 'T'], { cwd: root })
  mustSpawn('git', ['config', 'commit.gpgsign', 'false'], { cwd: root })
  // A detached maintenance process can prune objects while cp clones the fixture.
  mustSpawn('git', ['config', 'maintenance.auto', 'false'], { cwd: root })
  applyRecipe(root, BASE_RECIPE)
  applyRecipe(root, recipe)
  mustSpawn('git', ['add', '.'], { cwd: root, timeout: TEMPLATE_GIT_ADD_TIMEOUT_MS })
  mustSpawn('git', ['commit', '-q', '-m', 'init'], { cwd: root })
  return root
}

// THE ONE PIECE OF MODULE-LEVEL STATE IN THIS FILE, and the reason it is allowed:
// it is a handle cache for something that lives on the FILESYSTEM, i.e. the I/O
// boundary this repo's rules say state belongs at. It is never read by the tests
// and never handed out — callers only ever receive a fresh clone.
//
// SCOPE IS ONE WORKER PROCESS. vitest isolates each test file, so a file gets its
// own module instance and its own template; two files can never observe each
// other's, and no cross-worker locking is needed.
const templates = new Map()

process.on('exit', () => {
  for (const template of templates.values()) rmSync(template, { recursive: true, force: true })
})

function templateFor(recipe) {
  const key = JSON.stringify(recipe)
  const cached = templates.get(key)
  if (cached) return cached
  const built = buildTemplate(recipe)
  templates.set(key, built)
  return built
}

/**
 * Creates a git repo fixture satisfying strategy-test-run begin requirements.
 * Returns { repoRoot, runsRoot } for QA_STRATEGY_TEST_REPO_ROOT / QA_STRATEGY_TEST_RUNS_ROOT.
 *
 * `recipe` extends the base tree and is folded into the SAME single commit:
 *   dirs:  ['a/b']                        directories to create, empty
 *   files: [{ path, content }]            written after the base files, so a
 *                                         recipe may overwrite one of them
 *   trees: [{ from, to }]                 `cp -Rpc <REPO_ROOT>/from <root>/to`
 *
 * Anything a test wants UNCOMMITTED (a qa_plan.md the run is supposed to see as
 * untracked) must be written by the caller after this returns, not put in a recipe.
 */
export function createStrategyTestRepoFixture(recipe = {}) {
  const template = templateFor(recipe)
  const repoRoot = mkdtempSync(join(tmpdir(), 'st-repo-'))
  const runsRoot = mkdtempSync(join(tmpdir(), 'st-runs-'))
  // A no-hardlink clone avoids macOS cp/clonefile races while another test process
  // closes its fixture; every caller still receives an independent writable repository.
  mustSpawn('git', ['clone', '-q', '--no-hardlinks', template, repoRoot], { timeout: TEMPLATE_GIT_CLONE_TIMEOUT_MS })
  // Git does not carry empty directories or repository-local config through clone.
  // Restore both pieces of the fixture contract without sharing mutable .git files.
  mkdirSync(join(repoRoot, 'skills/strategy-test/drafts'), { recursive: true })
  mustSpawn('git', ['config', 'user.email', 't@t'], { cwd: repoRoot })
  mustSpawn('git', ['config', 'user.name', 'T'], { cwd: repoRoot })
  mustSpawn('git', ['config', 'commit.gpgsign', 'false'], { cwd: repoRoot })
  return { repoRoot, runsRoot }
}
