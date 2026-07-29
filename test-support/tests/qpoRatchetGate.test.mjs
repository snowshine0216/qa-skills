// The repo test that makes the qa-plan-orchestrator size + dependency
// ratchet (WS0-3) ENFORCING rather than descriptive: it builds current
// findings from the real tree and compares them against the committed
// baseline.json + assignments.json. A regression here — a module or function
// that grew, a new cycle, a new reverse dependency, an unassigned violation,
// or a baseline entry that should have been pruned — fails this test with a
// message naming the file/metric/values, not just "expected true, got false".
//
// It also pins cli.mjs's behavior: --help, an unknown flag, --update's
// refusal-on-regression (byte-for-byte proof), --update's exact-prune
// behavior, and — the one subprocess test in this file, covering the main
// guard and the real execution path per this repo's mocking rule — that the
// committed CLI exits 0 against the committed tree.

import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { repoRoot } from '../testRoots.mjs'
import { spawnResilient } from '../spawnResilient.mjs'
import { buildInventory } from '../qpo-ratchet/inventory.mjs'
import { listProductionModules } from '../qpo-ratchet/scope.mjs'
import { buildImportGraph } from '../qpo-ratchet/importGraph.mjs'
import { compareToBaseline, deriveFindings, computeViolationPaths, validateAssignments } from '../qpo-ratchet/ratchet.mjs'
import { runCli } from '../qpo-ratchet/cli.mjs'

// Measured, not guessed: these children were timed across a full idle run and
// three concurrent full-suite runs. The slowest sample in the repo was 13.6s and
// none of 417 exceeded 15s, so 30000 leaves >2x headroom over the measured tail —
// only a genuinely wedged child trips it. Bounding is the point: an unbounded slow
// child surfaces as a vitest testTimeout naming the TEST, while a bound surfaces as
// ETIMEDOUT naming the SPAWN, and spawnResilient then gives the transient one a retry.
//
// Comments go ABOVE the declaration: numericConstants() anchors on `\s*$`, so a
// trailing `// why` makes the value unresolvable and the gate silently falls back
// to its 30000 default.
const SPAWN_TIMEOUT_MS = 30000
// 1 x MAX_ATTEMPTS x SPAWN_TIMEOUT_MS
const ONE_SPAWN_BUDGET_MS = 60000

const REPO_ROOT = repoRoot()
const BASELINE_PATH = join(REPO_ROOT, 'test-support/qpo-ratchet/baseline.json')
const ASSIGNMENTS_PATH = join(REPO_ROOT, 'test-support/qpo-ratchet/assignments.json')

async function loadRealFindings() {
  const inventory = await buildInventory(REPO_ROOT)
  const files = await listProductionModules(REPO_ROOT)
  const graph = await buildImportGraph(REPO_ROOT, files)
  return deriveFindings(inventory.modules, graph)
}

function describeRegressions(comparison) {
  return JSON.stringify(
    {
      newOversizedModules: comparison.newOversizedModules,
      grownModules: comparison.grownModules,
      newOversizedFunctions: comparison.newOversizedFunctions,
      grownFunctions: comparison.grownFunctions,
      newCycles: comparison.newCycles,
      newReverseDeps: comparison.newReverseDeps,
    },
    null,
    2
  )
}

describe('the committed ratchet baseline is enforcing against the real tree', () => {
  it('compareToBaseline reports ok:true, naming any regression concretely on failure', async () => {
    const baseline = JSON.parse(readFileSync(BASELINE_PATH, 'utf8'))
    const current = await loadRealFindings()
    const comparison = compareToBaseline(baseline, current)
    expect(comparison.ok, `Ratchet regressions found:\n${describeRegressions(comparison)}`).toBe(true)
  })

  it('validateAssignments passes against the committed assignments.json', async () => {
    const assignments = JSON.parse(readFileSync(ASSIGNMENTS_PATH, 'utf8'))
    const current = await loadRealFindings()
    const result = validateAssignments(assignments, computeViolationPaths(current))
    expect(
      result,
      `assignments.json is out of sync with the current violation set:\n${JSON.stringify(result, null, 2)}`
    ).toEqual(expect.objectContaining({ ok: true, unassigned: [], unknownBatch: [] }))
  })

  it('the baseline contains no stale entries — every module/function that reached compliance has been pruned', async () => {
    const baseline = JSON.parse(readFileSync(BASELINE_PATH, 'utf8'))
    const current = await loadRealFindings()
    const comparison = compareToBaseline(baseline, current)
    expect(
      comparison.staleBaselineEntries,
      `baseline.json has entries that are already compliant — run --update to prune:\n${JSON.stringify(comparison.staleBaselineEntries, null, 2)}`
    ).toEqual([])
  })
})

describe('cli.mjs — --help and unknown flags', () => {
  it('--help exits 0 and prints usage', async () => {
    const logs = []
    const code = await runCli(['--help'], { log: (s) => logs.push(s), logError: () => {} })
    expect(code).toBe(0)
    expect(logs.join('\n')).toMatch(/Usage: node test-support\/qpo-ratchet\/cli\.mjs/)
  })

  it('an unknown flag exits 2 and names the flag', async () => {
    const errors = []
    const code = await runCli(['--bogus'], { log: () => {}, logError: (s) => errors.push(s) })
    expect(code).toBe(2)
    expect(errors.join('\n')).toContain('--bogus')
  })

  // Minor: renaming an oversized module or function is an unconditional hard
  // block (a rename produces a new baseline key -> ok:false -> --update
  // refuses), which WILL be hit repeatedly during the nine-batch
  // decomposition. The usage text should say so, and say what to do (hand-
  // edit baseline.json), rather than leaving the first person to hit it to
  // rediscover this from the source.
  it('--help explains that renaming a violation is a hard block requiring a hand-edit of baseline.json', async () => {
    const logs = []
    const code = await runCli(['--help'], { log: (s) => logs.push(s), logError: () => {} })
    expect(code).toBe(0)
    const usage = logs.join('\n')
    expect(usage).toMatch(/renam/i)
    expect(usage).toContain('baseline.json')
  })
})

// Fixtures below build a throwaway repoRoot with its own production tree and
// its own baseline.json — never the committed one — so these scenarios can
// exercise a genuine regression / a genuine resolution without touching real
// repository state.
function makeFakeRepo() {
  const fakeRoot = mkdtempSync(join(tmpdir(), 'qpo-ratchet-cli-'))
  const scriptsDir = join(fakeRoot, 'skills/qa-plan-orchestrator/scripts/lib')
  const ratchetDir = join(fakeRoot, 'test-support/qpo-ratchet')
  mkdirSync(scriptsDir, { recursive: true })
  mkdirSync(ratchetDir, { recursive: true })
  return { fakeRoot, scriptsDir, ratchetDir }
}

const linesOf = (n, statement) =>
  `${Array.from({ length: n - 1 }, (_, i) => `// pad ${i}`).join('\n')}\n${statement}\n`

describe('cli.mjs --update — refuses to add a new violation', () => {
  it('exits 1 and leaves baseline.json byte-for-byte unchanged when the tree has a regression', async () => {
    const { fakeRoot, scriptsDir, ratchetDir } = makeFakeRepo()
    try {
      // baseline says foo.mjs was 210 lines; the file on disk is now 250 — a
      // genuine growth regression, not a resolution.
      writeFileSync(join(scriptsDir, 'foo.mjs'), linesOf(250, 'export const x = 1'))
      const baseline = {
        oversizedModules: [{ path: 'skills/qa-plan-orchestrator/scripts/lib/foo.mjs', lines: 210 }],
        oversizedFunctions: [],
        cycles: [],
        reverseDeps: [],
      }
      const baselinePath = join(ratchetDir, 'baseline.json')
      const originalBytes = `${JSON.stringify(baseline, null, 2)}\n`
      writeFileSync(baselinePath, originalBytes)

      const errors = []
      const code = await runCli(['--update'], { repoRoot: fakeRoot, log: () => {}, logError: (s) => errors.push(s) })

      expect(code).toBe(1)
      expect(errors.join('\n')).toMatch(/regression/i)
      expect(readFileSync(baselinePath, 'utf8')).toBe(originalBytes)
    } finally {
      rmSync(fakeRoot, { recursive: true, force: true })
    }
  })

  it('prunes exactly the resolved entries and leaves the rest byte-stable, with a trailing newline', async () => {
    const { fakeRoot, scriptsDir, ratchetDir } = makeFakeRepo()
    try {
      // bar.mjs: still oversized at exactly the baseline value (no growth).
      // baz.mjs: baseline said 210, but the file on disk is now compliant.
      writeFileSync(join(scriptsDir, 'bar.mjs'), linesOf(220, 'export const bar = 1'))
      writeFileSync(join(scriptsDir, 'baz.mjs'), linesOf(50, 'export const baz = 1'))

      const baseline = {
        oversizedModules: [
          { path: 'skills/qa-plan-orchestrator/scripts/lib/bar.mjs', lines: 220 },
          { path: 'skills/qa-plan-orchestrator/scripts/lib/baz.mjs', lines: 210 },
        ],
        oversizedFunctions: [],
        cycles: [],
        reverseDeps: [],
        unresolvableDynamic: [],
        facadeRoutedImports: [],
      }
      const baselinePath = join(ratchetDir, 'baseline.json')
      writeFileSync(baselinePath, `${JSON.stringify(baseline, null, 2)}\n`)

      const logs = []
      const code = await runCli(['--update'], { repoRoot: fakeRoot, log: (s) => logs.push(s), logError: () => {} })

      expect(code).toBe(0)
      const expected = {
        oversizedModules: [{ path: 'skills/qa-plan-orchestrator/scripts/lib/bar.mjs', lines: 220 }],
        oversizedFunctions: [],
        cycles: [],
        reverseDeps: [],
        unresolvableDynamic: [],
        facadeRoutedImports: [],
      }
      const rewritten = readFileSync(baselinePath, 'utf8')
      expect(rewritten).toBe(`${JSON.stringify(expected, null, 2)}\n`)
      expect(rewritten.endsWith('\n') && !rewritten.endsWith('\n\n')).toBe(true)
      expect(logs.join('\n')).toMatch(/pruned 1 stale/i)
    } finally {
      rmSync(fakeRoot, { recursive: true, force: true })
    }
  })

  // Minor: pruneBaseline used to rebuild the baseline object with exactly
  // the four keys it knows about, so any future top-level baseline metadata
  // (e.g. a `generatedAt` stamp, or a schema version) would be silently
  // dropped by --update even though it was never part of what --update is
  // supposed to touch.
  it('preserves an unknown top-level baseline key across a prune', async () => {
    const { fakeRoot, scriptsDir, ratchetDir } = makeFakeRepo()
    try {
      writeFileSync(join(scriptsDir, 'baz.mjs'), linesOf(50, 'export const baz = 1'))
      const baseline = {
        schemaVersion: 3,
        oversizedModules: [{ path: 'skills/qa-plan-orchestrator/scripts/lib/baz.mjs', lines: 210 }],
        oversizedFunctions: [],
        cycles: [],
        reverseDeps: [],
        unresolvableDynamic: [],
      }
      const baselinePath = join(ratchetDir, 'baseline.json')
      writeFileSync(baselinePath, `${JSON.stringify(baseline, null, 2)}\n`)

      const code = await runCli(['--update'], { repoRoot: fakeRoot, log: () => {}, logError: () => {} })
      expect(code).toBe(0)

      const rewritten = JSON.parse(readFileSync(baselinePath, 'utf8'))
      expect(rewritten.schemaVersion).toBe(3)
      expect(rewritten.oversizedModules).toEqual([])
    } finally {
      rmSync(fakeRoot, { recursive: true, force: true })
    }
  })
})

// I5: the default (no-flag) check path's failure report was never asserted
// on its literal content — only /regression/i, which comes from --update's
// own refusal header, not from formatComparison/formatAssignmentIssues. A
// formatter emitting `GROWN module: undefined — baseline undefined ->
// current undefined` would have passed every other test in this file.
// Driving runCli([]) (the real default check path, not --update) against a
// fake repo with BOTH a genuine growth regression and a stale
// assignments.json pins the actual numbers and paths in the printed report.
describe('cli.mjs — default check path reports concrete regression + assignment text (I5)', () => {
  it('exits 1 and prints the exact growth numbers and the unassigned violation path', async () => {
    const { fakeRoot, scriptsDir, ratchetDir } = makeFakeRepo()
    try {
      // foo.mjs: baseline said 210 lines; on disk it is now 250 — growth.
      writeFileSync(join(scriptsDir, 'foo.mjs'), linesOf(250, 'export const x = 1'))
      const baseline = {
        oversizedModules: [{ path: 'skills/qa-plan-orchestrator/scripts/lib/foo.mjs', lines: 210 }],
        oversizedFunctions: [],
        cycles: [],
        reverseDeps: [],
        unresolvableDynamic: [],
      }
      writeFileSync(join(ratchetDir, 'baseline.json'), `${JSON.stringify(baseline, null, 2)}\n`)
      // assignments.json does not assign foo.mjs at all -> UNASSIGNED violation.
      const assignments = { batches: ['batch-1'], assignments: {} }
      writeFileSync(join(ratchetDir, 'assignments.json'), `${JSON.stringify(assignments, null, 2)}\n`)

      const errors = []
      const code = await runCli([], { repoRoot: fakeRoot, log: () => {}, logError: (s) => errors.push(s) })

      expect(code).toBe(1)
      const output = errors.join('\n')
      expect(output).toContain(
        'GROWN module: skills/qa-plan-orchestrator/scripts/lib/foo.mjs — baseline 210 -> current 250 lines'
      )
      expect(output).toContain(
        'UNASSIGNED violation (edit assignments.json): skills/qa-plan-orchestrator/scripts/lib/foo.mjs'
      )
    } finally {
      rmSync(fakeRoot, { recursive: true, force: true })
    }
  })
})

describe('cli.mjs — subprocess smoke test (main guard + real execution path)', () => {
  it('exits 0 when run as a real subprocess against the committed tree', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    const result = spawnResilient(process.execPath, ['test-support/qpo-ratchet/cli.mjs'], {
      timeout: SPAWN_TIMEOUT_MS,
      cwd: REPO_ROOT,
      encoding: 'utf8',
    })
    expect(result.status, `stdout:\n${result.stdout}\nstderr:\n${result.stderr}`).toBe(0)
  })

  it('--help as a real subprocess exits 0 and prints usage', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    const result = spawnResilient(process.execPath, ['test-support/qpo-ratchet/cli.mjs', '--help'], {
      timeout: SPAWN_TIMEOUT_MS,
      cwd: REPO_ROOT,
      encoding: 'utf8',
    })
    expect(result.status).toBe(0)
    expect(result.stdout).toMatch(/Usage: node test-support\/qpo-ratchet\/cli\.mjs/)
  })
})
