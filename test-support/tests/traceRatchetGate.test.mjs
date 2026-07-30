// test-support/tests/traceRatchetGate.test.mjs
// The repo test that makes the trace ratchet (plan S11 §2) ENFORCING rather
// than descriptive: it measures the real tree and compares it against the
// committed test-support/trace-ratchet/baseline.json. A lost trace call, a new
// spawn site with no runDir, a dispatch outside its bracket, or a stale
// baseline entry fails here naming the file and the numbers.
//
// IT IS IN THIS DIRECTORY ON PURPOSE. `test-support/tests/` is one of the four
// scopes .github/workflows/tests.yml and .githooks/pre-push run. A gate outside
// that list is a check nobody runs, which is the exact thing plan S11 §1
// existed to prevent.
//
// Mirrors qbtRatchetGate.test.mjs's shape, including the subprocess case that
// proves the CLI's main guard fires — this ratchet has its own CLI (see
// trace-ratchet/cli.mjs for why it is not a `--scope` of the shared one), so
// unlike the qbt gate it cannot borrow that coverage from elsewhere.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { repoRoot } from '../testRoots.mjs'
import { spawnResilient } from '../spawnResilient.mjs'
import { TRACE_SCOPE } from '../qpo-ratchet/scopes.mjs'
import { deriveTraceFindings } from '../trace-ratchet/traceAnalysis.mjs'
import { compareTraceBaseline } from '../trace-ratchet/traceRatchet.mjs'
import { collectSources } from '../trace-ratchet/cli.mjs'

// Measured the same way qbtRatchetGate.test.mjs measures its own: this child
// parses ~250 modules with acorn and finished well inside a second on every
// sample, so 30000 is a wedged-child bound rather than a performance budget.
//
// Comments go ABOVE the declaration: numericConstants() anchors on `\s*$`, so a
// trailing `// why` makes the value unresolvable and the gate silently falls
// back to its 30000 default.
const SPAWN_TIMEOUT_MS = 30000
// 1 x MAX_ATTEMPTS x SPAWN_TIMEOUT_MS
// 1 x MAX_ATTEMPTS x SPAWN_TIMEOUT_MS + SETUP_HEADROOM_MS. The +5000 is the
// headroom lib/spawnBudget/rule.mjs requires: at a flat 60000 this test had its
// entire budget consumed by the spawn and nothing left for its own setup.
const ONE_SPAWN_BUDGET_MS = 65000

const REPO_ROOT = repoRoot()
const BASELINE_PATH = join(REPO_ROOT, TRACE_SCOPE.baselinePath)

const loadRealFindings = async () => deriveTraceFindings(await collectSources(REPO_ROOT, TRACE_SCOPE), TRACE_SCOPE)
const loadBaseline = () => JSON.parse(readFileSync(BASELINE_PATH, 'utf8'))

describe('the committed trace baseline is enforcing against the real tree', () => {
  it('compareTraceBaseline reports ok:true, naming any regression concretely on failure', async () => {
    const comparison = compareTraceBaseline(loadBaseline(), await loadRealFindings())
    expect(comparison.ok, `Trace regressions found:\n${JSON.stringify({
      newUntracedSpawnSites: comparison.newUntracedSpawnSites,
      newUntracedDispatch: comparison.newUntracedDispatch,
      shrunkEmitters: comparison.shrunkEmitters,
      unverifiableSpawnSites: comparison.unverifiableSpawnSites,
    }, null, 2)}`).toBe(true)
  })

  it('the baseline contains no stale entries — every improvement has been recorded', async () => {
    const comparison = compareTraceBaseline(loadBaseline(), await loadRealFindings())
    expect(comparison.staleBaselineEntries,
      `baseline.json is behind the tree — run 'npm run ratchet:trace -- --update':\n${JSON.stringify(comparison.staleBaselineEntries, null, 2)}`
    ).toEqual([])
  })

  // The tree is clean TODAY and the point of a ratchet is to keep it that way,
  // so these two assert the state being locked in rather than a tolerated debt.
  // If either ever fails, the answer is to instrument the site, not to baseline
  // it: `--update` cannot bank a new violation, by design.
  it('every spawn site in both skills still passes its run directory', async () => {
    const findings = await loadRealFindings()
    expect(findings.untracedSpawnSites,
      'a spawn without runDir dispatches a subagent and records nothing — spawnAgents.mjs returns early on a null runDir'
    ).toEqual([])
  })

  it('no spawn site is unverifiable — every options object can be read', async () => {
    expect((await loadRealFindings()).unverifiableSpawnSites).toEqual([])
  })

  it('every dispatch branch runs inside its trace bracket', async () => {
    expect((await loadRealFindings()).untracedDispatch).toEqual([])
  })

  // A baseline of nothing would pass every assertion above while measuring
  // nothing at all — the failure mode of a gate is silence, not noise.
  it('the baseline actually measures something', async () => {
    const findings = await loadRealFindings()
    expect(findings.traceEmitters.length).toBeGreaterThan(5)
    expect(findings.traceEmitters.reduce((sum, row) => sum + row.count, 0)).toBeGreaterThan(15)
  })

  it('exits 0 as a real subprocess against the committed tree', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    const result = spawnResilient(process.execPath,
      ['test-support/trace-ratchet/cli.mjs'],
      { timeout: SPAWN_TIMEOUT_MS, cwd: REPO_ROOT, encoding: 'utf8' })
    expect(result.status, `stdout:\n${result.stdout}\nstderr:\n${result.stderr}`).toBe(0)
  })
})
