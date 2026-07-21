import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const LIB = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', 'lib')

describe('no silent figma degrade in prompts', () => {
  it('no phaseDescription/promptBuilder tells the agent to write BROWSER_CAPTURE_UNAVAILABLE and continue', () => {
    const files = [join(LIB, 'promptDrafting', 'promptBuilders.mjs'), ...readdirSync(join(LIB, 'phaseDescriptions')).map(f => join(LIB, 'phaseDescriptions', f))]
      .filter(f => f.endsWith('.mjs'))
    const offenders = files.filter(f => /BROWSER_CAPTURE_UNAVAILABLE/.test(readFileSync(f, 'utf8')))
    expect(offenders).toEqual([])
  })
})
