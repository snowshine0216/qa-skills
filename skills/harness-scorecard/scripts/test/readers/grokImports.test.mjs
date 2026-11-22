// Only Grok-only code may import from readers/grok/, so the Grok reader can be deleted on its own
// (plan-verify-areview-cost T3). Shared helpers live in readers/shared/, readers/areview/ or metrics/.
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const LIB = fileURLToPath(new URL('../../lib', import.meta.url))
const GROK_IMPORT = /from '[^']*\/grok\/[^']*'/

// The Grok collect source, the Grok-specific CLI read, and the Grok bot usage receipts.
const GROK_ONLY = ['cli/readCommand.mjs', 'collector/sources.mjs', 'readers/usage/index.mjs']

const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
  const abs = join(dir, entry.name)
  if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : walk(abs)
  return entry.name.endsWith('.mjs') ? [abs] : []
})

const importersOfGrok = () => walk(LIB)
  .map((abs) => relative(LIB, abs))
  .filter((rel) => !rel.startsWith('readers/grok/'))
  .filter((rel) => GROK_IMPORT.test(readFileSync(join(LIB, rel), 'utf8')))
  .sort()

describe('readers/grok import boundary', () => {
  it('only Grok-only modules import from readers/grok/', () => {
    expect(importersOfGrok()).toEqual(GROK_ONLY)
  })
})
