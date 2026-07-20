// Non-vacuity checks for the dynamic isolation gate (drift-remediation plan §2.6).
//
// The gate ITSELF lives in test-support/isolationGate.mjs and runs as its own
// sequential step in `npm test` (`npm run test:isolation`), NOT as a test in
// this pool: nesting a whole test runner inside the outer runner's worker pool
// doubles process pressure exactly when the pool is busiest, and this repository
// has suites that shell out to nvm-sourcing run.sh scripts and are sensitive to
// that. See isolationGate.mjs for the full rationale, including an explicit note
// that this restructure was NOT demonstrated to be the cause of the flaky
// qa-plan-gap-miner spawnSync failures — those are load-sensitive and reproduce
// with the gate entirely outside the pool.
//
// What remains here is the cheap half: proving the mechanism the gate depends
// on actually works. If QA_SKILLS_TEST_ROOT did not really redirect the
// knowledge root, the gate would pass for the wrong reason — it would simply be
// re-running the suites against the real workspace. These checks spawn nothing.

import { describe, it, expect } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { knowledgeRoot, repoRoot, testRoot } from '../testRoots.mjs'

describe('QA_SKILLS_TEST_ROOT redirection (the mechanism the isolation gate relies on)', () => {
  it('redirects the knowledge root to an explicit temporary tree', () => {
    const root = mkdtempSync(join(tmpdir(), 'qa-skills-testroot-'))
    try {
      expect(testRoot({ QA_SKILLS_TEST_ROOT: root })).toBe(root)
      expect(knowledgeRoot({ QA_SKILLS_TEST_ROOT: root })).toBe(join(root, 'knowledge'))
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('falls back to the real repository root when unset, empty or whitespace', () => {
    for (const env of [{}, { QA_SKILLS_TEST_ROOT: '' }, { QA_SKILLS_TEST_ROOT: '   ' }]) {
      expect(testRoot(env)).toBe(repoRoot())
    }
  })

  it('a poisoned catalog beside real articles is exactly what the gate builds', () => {
    const root = mkdtempSync(join(tmpdir(), 'qa-skills-poison-'))
    try {
      const knowledge = join(root, 'knowledge')
      mkdirSync(knowledge, { recursive: true })
      writeFileSync(join(knowledge, '_catalog.json'), '{ not valid json at all')

      const resolved = knowledgeRoot({ QA_SKILLS_TEST_ROOT: root })
      expect(existsSync(join(resolved, '_catalog.json'))).toBe(true)
      expect(() => JSON.parse(readFileSync(join(resolved, '_catalog.json'), 'utf8'))).toThrow()
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('the gate script exists and is wired into npm test as its own step', () => {
    const gate = join(repoRoot(), 'test-support', 'isolationGate.mjs')
    expect(existsSync(gate)).toBe(true)

    const pkg = JSON.parse(readFileSync(join(repoRoot(), 'package.json'), 'utf8'))
    expect(pkg.scripts['test:isolation']).toBe('node test-support/isolationGate.mjs')

    // #374: `npm test` no longer inlines the gate list — it delegates to a runner
    // that executes every gate and aggregates exit codes, because the old
    // `&&` chain let one vitest worker error silently skip this gate entirely.
    // The wiring still has to be provable, so follow the indirection rather than
    // relaxing the assertion.
    const runner = pkg.scripts.test.trim()
    const invocation = runner.startsWith('./')
      ? readFileSync(join(repoRoot(), runner.slice(2)), 'utf8')
      : runner
    expect(invocation).toContain('test:isolation')
  })

  it('#374: every gate npm test claims to run is actually invoked by the runner', () => {
    // The regression this pins: a gate that stops being invoked at all.
    //
    // Matching the raw file text would be VACUOUS — test-all.sh names all four
    // gates in its header comment, so a `toContain('test:isolation')` assertion
    // passes even after the gate is deleted from the GATES array. Strip comments
    // and require the actual `npm run <gate>` invocation, so only executable
    // lines can satisfy this.
    const pkg = JSON.parse(readFileSync(join(repoRoot(), 'package.json'), 'utf8'))
    const runner = pkg.scripts.test.trim()
    const raw = runner.startsWith('./') ? readFileSync(join(repoRoot(), runner.slice(2)), 'utf8') : runner
    const executable = raw
      .split('\n')
      .filter((line) => !line.trimStart().startsWith('#'))
      .join('\n')

    for (const gate of ['test:vitest', 'test:isolation', 'test:bash', 'test:bash:cleanup']) {
      expect(executable, `npm test must actually invoke ${gate}, not merely mention it`).toContain(
        `npm run ${gate}`,
      )
      expect(pkg.scripts[gate], `${gate} must be a defined script`).toBeTruthy()
    }
  })
})
