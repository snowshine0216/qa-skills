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

const REPO_ROOT = repoRoot()
const VITEST_BIN = join(REPO_ROOT, 'node_modules', 'vitest', 'vitest.mjs')

// The suites whose isolation this gate proves: the corpus test that used to read
// the generated catalog, and the fixture tests that used to read mutable output.
const AFFECTED_SUITES = [
  'skills/qa-plan-orchestrator/scripts/test/capabilityDiscovery.test.mjs',
  'skills/qa-browser-test/scripts/test/coverageContractRealPlanSmoke.test.mjs',
  'skills/qa-browser-test/scripts/test/seedNormalizer.test.mjs',
  'skills/qa-browser-test/scripts/test/fixtureProvenance.test.mjs',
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

function fail(message) {
  console.error(`isolation gate FAILED: ${message}`)
  process.exit(1)
}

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

  const result = spawnSync(
    process.execPath,
    [VITEST_BIN, 'run', '--reporter=basic', ...AFFECTED_SUITES],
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
  }

  console.log('isolation gate PASSED — affected suites are green against a poisoned, output-free test root')
  console.log(`  temp root: knowledge/ articles present, _catalog.json invalid, no output/qa-plan-orchestrator`)
} finally {
  rmSync(root, { recursive: true, force: true })
}
