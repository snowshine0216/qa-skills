// Recurrence guard: no committed test may depend on developer-generated state
// (drift-remediation plan §2.5).
//
// The two mutable dependencies this repository actually regressed on:
//
//   1. `knowledge/_catalog.json` — generated and GITIGNORED. A suite that read
//      it inherited whichever pipelines the developer had run locally, and —
//      because other suites rebuild the real catalog during the same run — its
//      verdict depended on WHEN it happened to read the file. That is exactly
//      how capabilityDiscovery.test.mjs's exit-gate pin passed alone and failed
//      inside a full `npm test`.
//   2. `output/qa-plan-orchestrator/**` and `output/verification/**` — run and
//      verification artifacts that exist only on the machine that generated
//      them. Tests that read these paths can pass locally and fail or skip on a
//      fresh checkout.
//
// WHAT THIS GUARD IS NOT: a static scan is a recurrence HINT, not the isolation
// proof. Indirect helpers and dynamically assembled paths can evade it.
// testRootIsolationGate.test.mjs is the dynamic proof — it re-runs the affected
// suites against a temporary test root with no output tree and a deliberately
// invalid catalog.
//
// Detection rule: flag a reference to one of those paths only when it is
// ANCHORED AT THE REAL REPOSITORY ROOT. Two things must therefore NOT be
// flagged, and both exist in-tree today:
//   - temp-dir I/O (`join(mkdtempSync(...), '_catalog.json')`) — legitimate, and
//     the only way to test the catalog reader's own I/O edge;
//   - bare path STRINGS used as data, never read (coverageRepairContext.test.mjs
//     feeds `output/qa-plan-orchestrator/...` literals to a path-policy
//     validator to assert they are DENIED — flagging those would punish a test
//     for testing the very rule this guard enforces).

import { describe, it, expect } from 'vitest'
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { repoRoot } from '../testRoots.mjs'

const REPO_ROOT = repoRoot()

// A path expression anchored at the real repository root, e.g.
// `join(REPO_ROOT, ...)`, `resolve(repoRoot(), ...)`, `knowledgeRoot()`,
// `process.cwd()`, or a `'..', '..', '..'` climb out of the test directory.
// Lower-case `repoRoot` variables are treated as repository anchors only for
// verification output; several tests intentionally give that name to a temp
// root while exercising qa-plan-orchestrator path policy.
const ROOT_ANCHOR_RE = /REPO_ROOT|repoRoot\(|\brepoRoot\b(?=[^\n]*(?:output\/verification|['"]output['"]\s*,\s*['"]verification['"]))|knowledgeRoot\(|testRoot\(|process\.cwd\(\)|(?:['"]\.\.['"]\s*,\s*){2,}/

const CATALOG_RE = /_catalog\.json/
// Matches both the joined literal (`'output/qa-plan-orchestrator/...'`) and the
// path-segment form (`join(root, 'output', 'qa-plan-orchestrator', ...)`).
const OUTPUT_RE = /output\/(?:qa-plan-orchestrator|verification)|['"]output['"]\s*,\s*['"](?:qa-plan-orchestrator|verification)['"]/

// This guard's own source quotes both paths while describing them.
const SELF = 'test-support/tests/testFixtureIsolation.test.mjs'

function trackedTestFiles() {
// MEASURED, not guessed. An instrumented probe timed every `git` child these tests
// start: 901ms max IDLE and 1494ms max under SIX concurrent full-suite runs across
// 382 samples (p99 1266ms) — about 2x amplification, NOT the 13.4x a node startup
// took in the same run. 4000 is 2.7x that worst case, so it catches a WEDGED git
// and never a merely slow one. Derivation:
// docs/handoffs/2026-07-30-unbounded-exec-bounds.md.
const GIT_TIMEOUT_MS = 4000

  const out = execFileSync('git', ['ls-files', '*.test.mjs'],
    { cwd: REPO_ROOT, encoding: 'utf8', timeout: GIT_TIMEOUT_MS })
  return out.split('\n').filter((f) => f.trim() !== '' && f !== SELF && existsSync(join(REPO_ROOT, f)))
}

function isCommentLine(line) {
  const t = line.trim()
  return t.startsWith('//') || t.startsWith('*') || t.startsWith('/*')
}

function violations(pathRe) {
  const found = []
  for (const file of trackedTestFiles()) {
    const lines = readFileSync(join(REPO_ROOT, file), 'utf8').split('\n')
    lines.forEach((line, i) => {
      if (isCommentLine(line)) return
      if (!pathRe.test(line)) return
      if (!ROOT_ANCHOR_RE.test(line)) return
      found.push(`${file}:${i + 1}: ${line.trim()}`)
    })
  }
  return found
}

describe('committed tests must not read developer-generated state', () => {
  it('no test reads the generated, gitignored knowledge/_catalog.json from the repository root', () => {
    expect(violations(CATALOG_RE)).toEqual([])
  })

  it('no test reads artifacts from repository-root run or verification output trees', () => {
    expect(violations(OUTPUT_RE)).toEqual([])
  })

  it('the scanner actually inspects a meaningful number of test files (guard is not vacuous)', () => {
    expect(trackedTestFiles().length).toBeGreaterThan(100)
  })

  it('the detection rule fires on a root-anchored read and stays quiet on temp-dir I/O', () => {
    const anchored = "const c = JSON.parse(readFileSync(join(REPO_ROOT, 'knowledge', '_catalog.json'), 'utf8'))"
    const tempDir = "writeFileSync(join(tmp, '_catalog.json'), JSON.stringify(catalog))"
    const anchoredOutput = "const p = join(REPO_ROOT, 'output', 'qa-plan-orchestrator', 'BCIN-8337', 'qa_plan_final.md')"
    const anchoredVerification = "const p = resolve(repoRoot(), 'output', 'verification', 'confluence-corpus', 's6')"
    const originalRegression = "const evaluationRoot = resolve(repoRoot, 'output', 'verification', 'confluence-corpus', 's6')"
    const bareString = "const TELEMETRY = 'output/qa-plan-orchestrator/BCIN-8337/runs/r1/eval/telemetry.json'"

    expect(CATALOG_RE.test(anchored) && ROOT_ANCHOR_RE.test(anchored)).toBe(true)
    expect(CATALOG_RE.test(tempDir) && ROOT_ANCHOR_RE.test(tempDir)).toBe(false)
    expect(OUTPUT_RE.test(anchoredOutput) && ROOT_ANCHOR_RE.test(anchoredOutput)).toBe(true)
    expect(OUTPUT_RE.test(anchoredVerification) && ROOT_ANCHOR_RE.test(anchoredVerification)).toBe(true)
    expect(OUTPUT_RE.test(originalRegression) && ROOT_ANCHOR_RE.test(originalRegression)).toBe(true)
    expect(OUTPUT_RE.test(bareString) && ROOT_ANCHOR_RE.test(bareString)).toBe(false)
  })
})
