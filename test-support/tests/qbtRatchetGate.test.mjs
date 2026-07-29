// test-support/tests/qbtRatchetGate.test.mjs
// The repo test that makes the qa-browser-test size + dependency ratchet
// ENFORCING rather than descriptive: it builds current findings from the
// real tree and compares them against the committed
// test-support/qbt-ratchet/{baseline,assignments}.json. A regression — a
// module or function that grew, a new cycle, a new reverse dependency, an
// unassigned violation, or a baseline entry that should have been pruned —
// fails here naming the file/metric/values.
//
// Mirrors qpoRatchetGate.test.mjs's first three cases. The CLI-behavior
// cases are NOT duplicated: cli.mjs is one implementation shared by both
// scopes and is already covered there and in qpoRatchetScopeCli.test.mjs.

import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { repoRoot } from '../testRoots.mjs'
import { spawnResilient } from '../spawnResilient.mjs'
import { buildInventory } from '../qpo-ratchet/inventory.mjs'
import { listProductionModules } from '../qpo-ratchet/scope.mjs'
import { buildImportGraph } from '../qpo-ratchet/importGraph.mjs'
import { compareToBaseline, deriveFindings, computeViolationPaths, validateAssignments } from '../qpo-ratchet/ratchet.mjs'
import { QBT_SCOPE } from '../qpo-ratchet/scopes.mjs'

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
const BASELINE_PATH = join(REPO_ROOT, QBT_SCOPE.baselinePath)
const ASSIGNMENTS_PATH = join(REPO_ROOT, QBT_SCOPE.assignmentsPath)

async function loadRealFindings() {
  const inventory = await buildInventory(REPO_ROOT, QBT_SCOPE)
  const files = await listProductionModules(REPO_ROOT, QBT_SCOPE)
  const graph = await buildImportGraph(REPO_ROOT, files, QBT_SCOPE)
  return deriveFindings(inventory.modules, graph, QBT_SCOPE.entrypoints)
}

describe('the committed qa-browser-test baseline is enforcing against the real tree', () => {
  it('compareToBaseline reports ok:true, naming any regression concretely on failure', async () => {
    const baseline = JSON.parse(readFileSync(BASELINE_PATH, 'utf8'))
    const comparison = compareToBaseline(baseline, await loadRealFindings())
    expect(comparison.ok, `Ratchet regressions found:\n${JSON.stringify({
      newOversizedModules: comparison.newOversizedModules,
      grownModules: comparison.grownModules,
      newOversizedFunctions: comparison.newOversizedFunctions,
      grownFunctions: comparison.grownFunctions,
      newCycles: comparison.newCycles,
      newReverseDeps: comparison.newReverseDeps,
    }, null, 2)}`).toBe(true)
  })

  it('validateAssignments passes against the committed assignments.json', async () => {
    const assignments = JSON.parse(readFileSync(ASSIGNMENTS_PATH, 'utf8'))
    const result = validateAssignments(assignments, computeViolationPaths(await loadRealFindings()))
    expect(result, `assignments.json is out of sync:\n${JSON.stringify(result, null, 2)}`)
      .toEqual(expect.objectContaining({ ok: true, unassigned: [], unknownBatch: [] }))
  })

  it('the baseline contains no stale entries — everything that reached compliance has been pruned', async () => {
    const baseline = JSON.parse(readFileSync(BASELINE_PATH, 'utf8'))
    const comparison = compareToBaseline(baseline, await loadRealFindings())
    expect(comparison.staleBaselineEntries,
      `baseline.json has already-compliant entries — run 'npm run ratchet:qbt -- --update':\n${JSON.stringify(comparison.staleBaselineEntries, null, 2)}`
    ).toEqual([])
  })

  it('exits 0 as a real subprocess against the committed tree', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    const result = spawnResilient(process.execPath,
      ['test-support/qpo-ratchet/cli.mjs', '--scope', 'qbt'],
      { timeout: SPAWN_TIMEOUT_MS, cwd: REPO_ROOT, encoding: 'utf8' })
    expect(result.status, `stdout:\n${result.stdout}\nstderr:\n${result.stderr}`).toBe(0)
  })
})
