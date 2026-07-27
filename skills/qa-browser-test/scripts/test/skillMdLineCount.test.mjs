import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const SKILL_PATH = join(__dirname, '..', '..', 'SKILL.md')

describe('SKILL.md size budget', () => {
  it('stays between 200 and 620 lines (per-unit rework + shared-session + Stage 6 parallel-dispatch protocol + coverage-contract v2 docs + ADR 0027 canonical run artifacts & migration + operator recovery verbs)', () => {
    // Count REAL lines. A well-formed text file ends with a trailing newline, and
    // `split('\n')` on such a file yields a final empty-string element — so the naive
    // `.split('\n').length` is always real-lines + 1. That off-by-one made this budget
    // mean 599, not 600 (and the floor mean 199, not 200): an exactly-600-line SKILL.md
    // failed a check named "stays between 200 and 600 lines".
    const lines = readFileSync(SKILL_PATH, 'utf8').replace(/\n$/, '').split('\n').length
    expect(lines).toBeGreaterThanOrEqual(200)
    expect(lines).toBeLessThanOrEqual(620)
  })
})
