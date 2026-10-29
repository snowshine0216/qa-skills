// QA_SKILLS_TEST_ROOT redirection, and the #374 guard that `npm test` invokes
// every gate it claims to run. The dynamic isolation gate these checks once
// backed was retired with qa-plan-orchestrator and qa-browser-test, whose
// suites were its only subjects; the redirection mechanism itself is still
// shared by every suite that resolves knowledge through testRoots.mjs.

import { describe, it, expect } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { knowledgeRoot, repoRoot, testRoot } from '../testRoots.mjs'

describe('QA_SKILLS_TEST_ROOT redirection', () => {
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

  it('#374: every gate npm test claims to run is actually invoked by the runner', () => {
    // The regression this pins: a gate that stops being invoked at all.
    //
    // Matching the raw file text would be VACUOUS — test-all.sh names its gates in
    // its header comment, so a `toContain('test:bash')` assertion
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

    for (const gate of ['test:vitest', 'test:bash', 'test:bash:cleanup']) {
      expect(executable, `npm test must actually invoke ${gate}, not merely mention it`).toContain(
        `npm run ${gate}`,
      )
      expect(pkg.scripts[gate], `${gate} must be a defined script`).toBeTruthy()
    }
  })
})
