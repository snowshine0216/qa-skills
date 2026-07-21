// Pins production scope for the qa-plan-orchestrator size ratchet (WS0-1).
// isProductionModule is a pure predicate over a POSIX-relative path.
// listProductionModules is the one function in the ratchet core allowed to
// touch the filesystem — verified here against a throwaway temp tree so the
// test never depends on (or mutates) the real skills/ directory.

import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { isProductionModule, listProductionModules } from '../qpo-ratchet/scope.mjs'

describe('isProductionModule — accepts real production paths', () => {
  it('accepts a lib module', () => {
    expect(isProductionModule('skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs')).toBe(true)
  })

  it('accepts a top-level entry script', () => {
    expect(isProductionModule('skills/qa-plan-orchestrator/scripts/run-eval-orchestrator.mjs')).toBe(true)
  })
})

describe('isProductionModule — rejects excluded paths', () => {
  it('rejects a spec file directly under scripts/test/', () => {
    expect(isProductionModule('skills/qa-plan-orchestrator/scripts/test/foo.test.mjs')).toBe(false)
  })

  it('rejects a non-spec file nested under scripts/test/ (fixtures at depth)', () => {
    expect(isProductionModule('skills/qa-plan-orchestrator/scripts/test/fixtures/bar.mjs')).toBe(false)
  })

  it('rejects a *.test.mjs file outside scripts/test/', () => {
    expect(isProductionModule('skills/qa-plan-orchestrator/scripts/lib/thing.test.mjs')).toBe(false)
  })

  it('rejects anything under a node_modules path segment', () => {
    expect(isProductionModule('skills/qa-plan-orchestrator/scripts/node_modules/x/y.mjs')).toBe(false)
  })

  it('rejects a non-.mjs file', () => {
    expect(isProductionModule('skills/qa-plan-orchestrator/scripts/lib/notes.md')).toBe(false)
  })

  it('rejects any path outside skills/qa-plan-orchestrator/scripts/', () => {
    expect(isProductionModule('skills/other-skill/scripts/lib/thing.mjs')).toBe(false)
    expect(isProductionModule('lib/thing.mjs')).toBe(false)
  })

  it('rejects an oversized file placed under an excluded path — no violation is possible', () => {
    // A later task will assert the end-to-end "no violation" behavior; here we
    // only need isProductionModule to be false so that door is closed.
    expect(isProductionModule('skills/qa-plan-orchestrator/scripts/test/fixtures/huge.mjs')).toBe(false)
  })
})

describe('listProductionModules — walks a real tree deterministically', () => {
  it('returns a sorted list honoring every exclusion rule at once', async () => {
    const repoRoot = mkdtempSync(join(tmpdir(), 'qpo-ratchet-scope-'))
    try {
      const scriptsDir = join(repoRoot, 'skills/qa-plan-orchestrator/scripts')
      mkdirSync(join(scriptsDir, 'lib/fixtures'), { recursive: true })
      mkdirSync(join(scriptsDir, 'test/fixtures'), { recursive: true })
      mkdirSync(join(scriptsDir, 'node_modules/dep'), { recursive: true })

      writeFileSync(join(scriptsDir, 'run-eval-orchestrator.mjs'), '// entry\n')
      writeFileSync(join(scriptsDir, 'lib/runPhase.mjs'), '// lib\n')
      writeFileSync(join(scriptsDir, 'lib/thing.test.mjs'), '// spec next to source\n')
      writeFileSync(join(scriptsDir, 'lib/notes.md'), '# not code\n')
      writeFileSync(join(scriptsDir, 'lib/fixtures/huge.mjs'), '// excluded fixture\n')
      writeFileSync(join(scriptsDir, 'test/foo.test.mjs'), '// excluded spec\n')
      writeFileSync(join(scriptsDir, 'test/fixtures/bar.mjs'), '// excluded fixture under test\n')
      writeFileSync(join(scriptsDir, 'node_modules/dep/index.mjs'), '// excluded dependency\n')

      const result = await listProductionModules(repoRoot)

      expect(result).toEqual([
        'skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs',
        'skills/qa-plan-orchestrator/scripts/run-eval-orchestrator.mjs',
      ])
      expect(result).toEqual([...result].sort())
    } finally {
      rmSync(repoRoot, { recursive: true, force: true })
    }
  })
})
