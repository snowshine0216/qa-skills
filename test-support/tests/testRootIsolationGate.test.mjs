// DYNAMIC isolation proof (drift-remediation plan §2.6).
//
// testFixtureIsolation.test.mjs scans test SOURCES for root-anchored reads of
// developer-generated state. That is a recurrence hint, not the acceptance
// proof: a helper two modules deep, or a path assembled at runtime, can reach
// the developer's catalog/output without any single line looking suspicious.
//
// So this gate re-runs the affected suites in a subprocess pointed at a
// throwaway test root that contains:
//
//   - the committed knowledge ARTICLES (so in-memory catalog building still has
//     a real corpus to build from);
//   - a deliberately INVALID `knowledge/_catalog.json` — anything that still
//     reads the generated cache parses garbage and fails;
//   - NO `output/qa-plan-orchestrator` directory at all;
//   - explicit temporary FQPO_RUN_DIR and FQPO_PARITY_MAP_DIR.
//
// WHAT EACH LAYER ACTUALLY COVERS — the two guards are complementary, and
// neither is sufficient alone:
//
//   - This gate redirects state resolution through `testRoots.mjs`. It therefore
//     proves isolation for anything that resolves its roots through the shared
//     resolver, INCLUDING indirect helpers and paths assembled at runtime, which
//     a source scan cannot see.
//   - It does NOT catch a test that hardcodes `join(REPO_ROOT, 'knowledge',
//     '_catalog.json')`, because such a path bypasses the resolver by
//     construction. That form is precisely what the static scanner in
//     testFixtureIsolation.test.mjs rejects.
//
// Together: the scanner bans root-anchored literals, and this gate proves the
// remaining resolver-routed paths cannot recover developer state.
//
// SAFETY: the real workspace directories are never renamed, moved or hidden —
// the temp root is additive and selected via QA_SKILLS_TEST_ROOT, so concurrent
// test runs (and the developer's own catalog) are unaffected.

import { describe, it, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { knowledgeRoot, repoRoot } from '../testRoots.mjs'

const REPO_ROOT = repoRoot()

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

  // Deliberately absent: output/qa-plan-orchestrator. Present but empty:
  // the run/parity roots, so nothing falls back to a committed shard.
  mkdirSync(join(root, 'run'), { recursive: true })
  mkdirSync(join(root, 'parity'), { recursive: true })

  return root
}

describe('affected suites survive a poisoned, output-free test root', () => {
  // Non-vacuity: prove the poison is REACHABLE through the resolver before
  // relying on "the suites passed". If QA_SKILLS_TEST_ROOT did not actually
  // redirect the knowledge root, the gate below would pass for the wrong reason
  // — it would just be re-running the suites against the real workspace.
  it('the poisoned catalog is live and reachable through the shared resolver', () => {
    const root = buildPoisonedTestRoot()
    try {
      const resolved = knowledgeRoot({ QA_SKILLS_TEST_ROOT: root })
      expect(resolved).toBe(join(root, 'knowledge'))
      // Committed articles are present...
      expect(existsSync(join(resolved, 'domain', 'capability-matrix-advanced-sort.md'))).toBe(true)
      // ...and the generated cache beside them is unparseable on purpose.
      expect(() => JSON.parse(readFileSync(join(resolved, '_catalog.json'), 'utf8'))).toThrow()
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('passes with an invalid catalog, no output tree, and temporary run/parity roots', () => {
    const root = buildPoisonedTestRoot()
    try {
      expect(existsSync(join(root, 'output', 'qa-plan-orchestrator'))).toBe(false)

      const result = spawnSync(
        'npx',
        ['vitest', 'run', '--reporter=basic', ...AFFECTED_SUITES],
        {
          cwd: REPO_ROOT,
          encoding: 'utf8',
          env: {
            ...process.env,
            QA_SKILLS_TEST_ROOT: root,
            FQPO_RUN_DIR: join(root, 'run'),
            FQPO_PARITY_MAP_DIR: join(root, 'parity'),
            // Never let the nested run inherit a watch/UI mode.
            CI: '1',
          },
        },
      )

      const output = `${result.stdout ?? ''}${result.stderr ?? ''}`
      // status null => killed by a signal (CPU saturation), which is an
      // environment fact, not an isolation failure. Surface it explicitly
      // rather than reporting a misleading isolation regression.
      expect(result.status, `nested vitest did not exit cleanly:\n${output.slice(-4000)}`).toBe(0)
      expect(output).not.toMatch(/\bfailed\b/i)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  }, 180000)
})
