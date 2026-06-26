// skills/library-language-users/scripts/test/derive.test.mjs
import { describe, it, expect } from 'vitest'
import { isBaseLanguage, buildBaseIndex, resolveBase, deriveUsername } from '../lib/derive.mjs'

// In the live env a base has baseLangLcid === 0; a derived custom points at its parent's lcid.
const LANGS = [
  { name: 'Chinese (Simplified)', id: 'C1', lcid: 2052, baseLangLcid: 0, baseLanguageLcid: 2052, languageAbbreviation: 'zh_CN' },
  { name: 'English (India)', id: 'E1', lcid: 16393, baseLangLcid: 0, baseLanguageLcid: 16393, languageAbbreviation: 'en_IN' },
  { name: 'English (India) (1)', id: 'E2', lcid: 1064969, baseLangLcid: 16393, baseLanguageLcid: 16393, languageAbbreviation: 'en_IN_1' },
]

describe('isBaseLanguage', () => {
  it('is true when baseLangLcid is 0 and false for a derived custom', () => {
    expect(isBaseLanguage(LANGS[1])).toBe(true)
    expect(isBaseLanguage(LANGS[2])).toBe(false)
  })
})

describe('buildBaseIndex + resolveBase', () => {
  const idx = buildBaseIndex(LANGS)

  it('resolves a base by exact name (case-insensitive)', () => {
    expect(resolveBase('english (india)', idx)).toMatchObject({ lcid: 16393, name: 'English (India)' })
  })

  it('resolves a base by numeric lcid', () => {
    expect(resolveBase(2052, idx)).toMatchObject({ name: 'Chinese (Simplified)' })
  })

  it('resolves a base by numeric-string lcid', () => {
    expect(resolveBase('16393', idx)).toMatchObject({ name: 'English (India)' })
  })

  it('returns null for an unknown base and never resolves a derived custom', () => {
    expect(resolveBase('Klingon', idx)).toBeNull()
    expect(resolveBase(1064969, idx)).toBeNull() // custom lcid, not a base
    expect(resolveBase('English (India) (1)', idx)).toBeNull()
  })
})

describe('deriveUsername', () => {
  it('joins source user and the abbreviation with underscores converted to hyphens', () => {
    expect(deriveUsername('aexpm', 'en_IN')).toBe('aexpm_en-IN')
    expect(deriveUsername('aexpm', 'zh_CN')).toBe('aexpm_zh-CN')
  })
})
