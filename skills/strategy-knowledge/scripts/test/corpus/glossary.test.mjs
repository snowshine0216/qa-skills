import { describe, expect, it } from 'vitest'
import { expandGlossaryTokens, snapshotGlossary, validateGlossary } from '../../lib/corpus/glossary.mjs'

const entries = [
  ['DDA', 'Direct Data Access'], ['DA', 'Derived Attribute'], ['NDE', 'New derived element'],
  ['ICS', 'In canvas selector'], ['NA', 'normal attribute'], ['PS', 'Panel Stack'],
].map(([abbreviation, expansion], index) => ({
  entry_id: `company-abbreviation-${abbreviation.toLowerCase()}`,
  abbreviation, expansion, version: 1, status: 'active', order: index,
}))

describe('company abbreviation glossary', () => {
  it('expands exact tokens case-insensitively in one longest-first pass', () => {
    const glossarySnapshot = snapshotGlossary({ schema_version: 1, entries })
    const result = expandGlossaryTokens({
      text: 'dda with DA, NDE, ICS, NA and PS; DDATA stays raw.', glossarySnapshot,
    })
    expect(result.expandedText).toBe(
      'dda (Direct Data Access) with DA (Derived Attribute), NDE (New derived element), ICS (In canvas selector), NA (normal attribute) and PS (Panel Stack); DDATA stays raw.',
    )
    expect(result.matches.map(match => match.entry_id)).toEqual(entries.map(entry => entry.entry_id))
    expect(result.expandedText).not.toContain('Direct Derived Attribute Access')
  })

  it('produces one order-independent snapshot digest and rejects duplicate tokens', () => {
    const forward = snapshotGlossary({ schema_version: 1, entries })
    const reverse = snapshotGlossary({ schema_version: 1, entries: [...entries].reverse() })
    expect(forward.digest).toMatch(/^sha256:[a-f0-9]{64}$/)
    expect(reverse.digest).toBe(forward.digest)
    expect(() => validateGlossary({ schema_version: 1, entries: [...entries, { ...entries[0], entry_id: 'duplicate', abbreviation: 'dda' }] }))
      .toThrow(/duplicate/i)
  })
})
