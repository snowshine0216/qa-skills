import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const LIB = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', 'lib')

describe('no silent figma degrade in prompts', () => {
  // Batch-5: promptBuilders.mjs is now a 29-line re-export facade; the prose this guard
  // polices lives across its 10 leaves under promptDrafting/. Enumerating specific files
  // let the guard go silently blind when code moved out from under it (a leaf could add
  // BROWSER_CAPTURE_UNAVAILABLE and this test would stay green). Sweep the whole lib tree
  // instead, following the same recursive-discovery pattern as the companion sentinel sweep
  // in promptBuilders.figmaSentinel.test.mjs ("no bare 'DEFERRED EVIDENCE' substring...").
  it('no lib module tells the agent to write BROWSER_CAPTURE_UNAVAILABLE and continue', () => {
    const offenders = readdirSync(LIB, { recursive: true })
      .filter((f) => f.endsWith('.mjs'))
      .filter((f) => /BROWSER_CAPTURE_UNAVAILABLE/.test(readFileSync(join(LIB, f), 'utf8')))
    expect(offenders).toEqual([])
  })
})
