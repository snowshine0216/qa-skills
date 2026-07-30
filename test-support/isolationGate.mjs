#!/usr/bin/env node
// DYNAMIC isolation gate (drift-remediation plan §2.6).
//
// Re-runs the suites that used to depend on developer-generated state against a
// throwaway test root containing:
//
//   - the committed knowledge ARTICLES (so in-memory catalog building still has
//     a real corpus to build from);
//   - a deliberately INVALID `knowledge/_catalog.json` — anything that still
//     reads the generated cache parses garbage and fails;
//   - NO `output/qa-plan-orchestrator` directory at all;
//   - explicit temporary FQPO_RUN_DIR and FQPO_PARITY_MAP_DIR.
//
// If the suites pass there, they cannot be recovering developer state by any
// route that goes through the shared resolver, direct or indirect.
//
// WHY THIS IS A SCRIPT AND NOT A VITEST TEST
// ------------------------------------------
// It was a vitest test first. Nesting a whole test runner inside the outer
// runner's worker pool is the wrong shape: it doubles process pressure at the
// exact moment the pool is busiest, and this repository already has suites that
// shell out to nvm-sourcing run.sh scripts and are sensitive to that. Running
// it sequentially is also simply faster.
//
// Honest note on the evidence: two full runs with this gate excluded came out
// clean while several runs with it included failed, which looked like proof
// that the nesting caused those failures. It is not proof — a later run with
// the gate fully outside the pool failed the same way, and a direct `vitest
// run` with no exclusions failed too. The gap-miner spawnSync failures are
// load-sensitive and nondeterministic on a contended machine; this restructure
// removes a real source of pressure but was NOT demonstrated to be their cause.
//
// So it runs SEQUENTIALLY as its own step in `npm test`, after `test:vitest`.
// It is still a hard gate — a non-zero exit here fails `npm test` — it simply
// no longer competes with the pool it is meant to be checking.
//
// SAFETY: the real workspace directories are never renamed, moved or hidden —
// the temp root is additive and selected via QA_SKILLS_TEST_ROOT, so concurrent
// test runs (and the developer's own catalog) are unaffected.

import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { repoRoot } from './testRoots.mjs'
import { resolveVitestBin } from './resolveVitestBin.mjs'

const REPO_ROOT = repoRoot()
// ASKED OF NODE, not joined onto REPO_ROOT. A linked worktree under
// `.claude/worktrees/` has its own — empty — `node_modules`, so the literal
// join pointed at a file that does not exist and this gate exited 1 with
// MODULE_NOT_FOUND on every worktree, failing `npm test` for a reason unrelated
// to any test. See resolveVitestBin.mjs for why the answer is allowed to live
// outside REPO_ROOT.
const VITEST_BIN = resolveVitestBin({ repoRoot: REPO_ROOT })

// The suites whose isolation this gate proves: the corpus test that used to read
// the generated catalog, and the fixture tests that used to read mutable output.
//
// WS0-4b review finding 5: the eight cliMatrix.*.test.mjs suites (the CLI
// compatibility oracle for the runPhase.mjs/refine.mjs decomposition) were
// never in this list, so a prior "isolation gate PASSED" report proved nothing
// about them — they could have been silently depending on developer-generated
// state (a real knowledge/_catalog.json, a real output/qa-plan-orchestrator
// tree) with no gate ever having exercised that possibility.
const AFFECTED_SUITES = [
  'skills/qa-plan-orchestrator/scripts/test/capability/capabilityDiscovery.test.mjs',
  'skills/qa-browser-test/scripts/test/coverageContractRealPlanSmoke.test.mjs',
  'skills/qa-browser-test/scripts/test/object-provisioning/seedNormalizer.test.mjs',
  'skills/qa-browser-test/scripts/test/fixtureProvenance.test.mjs',
  'skills/qa-plan-orchestrator/scripts/test/cliMatrix.runPhase.test.mjs',
  'skills/qa-plan-orchestrator/scripts/test/cliMatrix.refine.test.mjs',
  'skills/qa-plan-orchestrator/scripts/test/cliMatrix.runPhase2_5.test.mjs',
  'skills/qa-plan-orchestrator/scripts/test/cliMatrix.runPhase4_5.test.mjs',
  'skills/qa-plan-orchestrator/scripts/test/eval/cliMatrix.runEvalOrchestrator.test.mjs',
  'skills/qa-plan-orchestrator/scripts/test/capability/cliMatrix.canaryCapabilityFetch.test.mjs',
  'skills/qa-plan-orchestrator/scripts/test/fixtureGeneration/cliMatrix.generateFixture.test.mjs',
  'skills/qa-plan-orchestrator/scripts/test/cost/cliMatrix.costTrackerHook.test.mjs',
]

const KNOWLEDGE_SUBDIRS = ['domain', 'operational', 'cross_functional']

function buildPoisonedTestRoot() {
  const root = mkdtempSync(join(tmpdir(), 'qa-skills-isolation-root-'))
  const knowledge = join(root, 'knowledge')
  mkdirSync(knowledge, { recursive: true })

  // Committed article sources only — copied, never linked back to the real tree.
  for (const sub of KNOWLEDGE_SUBDIRS) {
    const src = join(REPO_ROOT, 'knowledge', sub)
    if (existsSync(src)) cpSync(src, join(knowledge, sub), { recursive: true })
  }

  // The poison: anything still reading the generated cache gets invalid JSON.
  writeFileSync(join(knowledge, '_catalog.json'), '{ not valid json at all')

  // Deliberately absent: output/qa-plan-orchestrator. Present but empty: the
  // run/parity roots, so nothing falls back to a committed shard.
  mkdirSync(join(root, 'run'), { recursive: true })
  mkdirSync(join(root, 'parity'), { recursive: true })

  return root
}

// Collects failures rather than exiting inline: `process.exit` inside the try
// block would skip the finally and leak the temp knowledge copy on every failed
// run.
const failures = []
const fail = (message) => failures.push(message)

const root = buildPoisonedTestRoot()
try {
  // Non-vacuity: the poison must be reachable through the shared resolver,
  // otherwise "the suites passed" would just mean they ran against the real
  // workspace.
  if (existsSync(join(root, 'output', 'qa-plan-orchestrator'))) {
    fail('temp root unexpectedly contains an output/qa-plan-orchestrator tree')
  }
  if (!existsSync(join(root, 'knowledge', 'domain', 'capability-matrix-advanced-sort.md'))) {
    fail('temp root is missing the committed articles the corpus test needs')
  }

  // vitest treats trailing arguments as FILTERS, not as required files: a run
  // whose filters match only some suites still exits 0. So a renamed or moved
  // suite would silently drop out of this gate while it still printed PASSED —
  // the same "check that cannot fail" defect this branch exists to remove.
  // Verify each path exists BEFORE running, and verify the count AFTER.
  const missing = AFFECTED_SUITES.filter((rel) => !existsSync(join(REPO_ROOT, rel)))
  if (missing.length > 0) {
    fail(`these suites no longer exist at the paths this gate checks: ${missing.join(', ')}`)
  }

  if (failures.length === 0) {
    const result = spawnSync(
      process.execPath,
      [VITEST_BIN, 'run', '--reporter=dot', ...AFFECTED_SUITES],
      {
        cwd: REPO_ROOT,
        encoding: 'utf8',
        stdio: 'pipe',
        env: {
          ...process.env,
          QA_SKILLS_TEST_ROOT: root,
          FQPO_RUN_DIR: join(root, 'run'),
          FQPO_PARITY_MAP_DIR: join(root, 'parity'),
          CI: '1',
        },
      },
    )

    const output = `${result.stdout ?? ''}${result.stderr ?? ''}`
    if (result.status !== 0) {
      console.error(output.slice(-6000))
      fail(`nested run exited ${result.status}${result.signal ? ` (signal ${result.signal})` : ''}`)
    } else {
      // "Test Files  4 passed (4)" — the parenthesised total is how many files
      // the run actually collected.
      const counted = output.match(/Test Files\s+.*?\((\d+)\)/)
      if (!counted) {
        fail(`could not read the nested run's test-file count from its output:\n${output.slice(-2000)}`)
      } else if (Number(counted[1]) !== AFFECTED_SUITES.length) {
        fail(`nested run covered ${counted[1]} test file(s), expected ${AFFECTED_SUITES.length} — a suite was renamed, moved, or filtered out`)
      }
      // The parenthesised total counts skipped files too, so `1 passed | 3
      // skipped (4)` would otherwise satisfy the count check above.
      //
      // Scoped to vitest's own summary lines: a bare /skipped/ over all output
      // also matches application logging (capabilityDiscovery legitimately
      // prints "discovery skipped, degrading to no candidate" while proving the
      // invalid-catalog path), which made this gate fail on a healthy run.
      const summary = output.match(/(Test Files|Tests)\s+.*$/gm)?.join('\n') ?? ''
      if (/\bskipped\b/.test(summary)) {
        fail(`nested run reported skipped tests; this gate requires all ${AFFECTED_SUITES.length} suites to execute:\n${summary}`)
      }
    }
  }
} finally {
  rmSync(root, { recursive: true, force: true })
}

if (failures.length > 0) {
  for (const message of failures) console.error(`isolation gate FAILED: ${message}`)
  process.exit(1)
}

console.log(`isolation gate PASSED — ${AFFECTED_SUITES.length} suites green against a poisoned, output-free test root`)
console.log('  temp root: knowledge/ articles present, _catalog.json invalid, no output/qa-plan-orchestrator')
// Be precise about what this proves. Only capabilityDiscovery resolves its
// corpus through knowledgeRoot(), so it is the suite the invalid catalog
// actually tests. The other three are proven hermetic a different way: they read
// COMMITTED fixtures by file-relative path, and the static scanner
// (test-support/tests/testFixtureIsolation.test.mjs) is what stops them
// reaching for the developer's output tree. Claiming the poison exercises all
// four would overstate this gate.
//
// The eight cliMatrix.*.test.mjs suites (added WS0-4b review finding 5) are
// hermetic a third way: every fixture builds its own mkdtempSync run dir (and,
// where relevant, its own KNOWLEDGE_DIR / FQPO_PARITY_MAP_DIR temp dir) and
// passes it explicitly via CLI arg or env var — none of them default to the
// shared knowledgeRoot() resolver or `output/qa-plan-orchestrator`. Running
// them here proves that claim rather than assuming it: a suite that secretly
// fell back to real workspace state would fail against this poisoned root.
console.log('  poison exercised by: capabilityDiscovery (resolver-routed corpus);')
console.log('  the fixture suites are covered by committed-fixture reads + the static scanner;')
console.log('  the cliMatrix suites are covered by per-test mkdtempSync run/knowledge dirs, never the shared resolver')
