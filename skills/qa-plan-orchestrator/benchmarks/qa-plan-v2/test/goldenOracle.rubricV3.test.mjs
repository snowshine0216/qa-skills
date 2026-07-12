import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { extractRubricVersion } from '../lib/goldenOracle.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const RUBRIC_PATH = join(__dirname, '..', 'perPhase', 'graderPrompts', 'goldenOracle.md')

describe('golden-oracle rubric v3', () => {
  const rubric = readFileSync(RUBRIC_PATH, 'utf8')

  it('bumps the Output-block version literal to v3 (extractRubricVersion source of truth)', () => {
    expect(extractRubricVersion(rubric)).toBe('v3')
  })

  it('bumps the heading to v3', () => {
    expect(rubric).toMatch(/# Golden-oracle judge rubric — v3/)
  })

  it('rule 1 — mandatory verdict, verbatim', () => {
    expect(rubric).toContain('Emit exactly one verdict for EVERY GOLDEN_LEAVES entry.')
    expect(rubric).toContain('never skip, never drop, never merge entries.')
  })

  it('rule 2 — binding-constraint ancestor-path rule (name-based, depth-agnostic, path_variant)', () => {
    expect(rubric).toContain('by name, at any depth')
    expect(rubric).toContain('"path_variant": true')
    expect(rubric).toContain('only *matching* is loosened')
  })

  it('rule 3 — declaration-credit rule with BOTH grammars embedded verbatim', () => {
    expect(rubric).toContain('- Applies to: <token>/<mode>; …')
    expect(rubric).toContain('- Iterates: <dimension-id> = <value>; <value>; …')
    expect(rubric).toContain('steps instruct executing the')
    expect(rubric).toContain('steps never iterate is NOT')
  })
})
