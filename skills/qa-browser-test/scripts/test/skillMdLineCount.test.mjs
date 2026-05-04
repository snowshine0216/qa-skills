import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const SKILL_PATH = join(__dirname, '..', '..', 'SKILL.md')

describe('SKILL.md size budget', () => {
  it('stays between 200 and 350 lines (per-unit rework adds filesystem layout + stage 5 protocol)', () => {
    const lines = readFileSync(SKILL_PATH, 'utf8').split('\n').length
    expect(lines).toBeGreaterThanOrEqual(200)
    expect(lines).toBeLessThanOrEqual(350)
  })
})
