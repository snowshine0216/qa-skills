// skills/library-language-users/scripts/test/languages.test.mjs
import { describe, it, expect, vi } from 'vitest'
import { ensureBaseLanguage } from '../lib/languages.mjs'

const ZH = { name: 'Chinese (Simplified)', id: 'C1', lcid: 2052, baseLangLcid: 0, baseLanguageLcid: 2052, languageAbbreviation: 'zh_CN' }
const ARGS = (over) => ({ baseUrl: 'B', session: 'S', languages: [ZH], ...over })

describe('ensureBaseLanguage', () => {
  it('reuses an existing base resolved by lcid (present, no create call)', async () => {
    const rest = { createLanguage: vi.fn() }
    const res = await ensureBaseLanguage(rest, ARGS({ entry: { name: 'Chinese (Simplified)', lcid: 2052 } }))
    expect(res).toEqual({ status: 'present', language: ZH })
    expect(rest.createLanguage).not.toHaveBeenCalled()
  })

  it('reuses an existing base resolved by name when no lcid is given', async () => {
    const rest = { createLanguage: vi.fn() }
    const res = await ensureBaseLanguage(rest, ARGS({ entry: { name: 'Chinese (Simplified)' } }))
    expect(res).toEqual({ status: 'present', language: ZH })
    expect(rest.createLanguage).not.toHaveBeenCalled()
  })

  it('adds the base via createLanguage when it is missing from the metadata', async () => {
    const created = { name: 'English (India)', id: 'E1', lcid: 16393, baseLangLcid: 0, baseLanguageLcid: 16393, languageAbbreviation: 'en_IN' }
    const rest = { createLanguage: vi.fn(async () => created) }
    const res = await ensureBaseLanguage(rest, ARGS({ entry: { name: 'English (India)', lcid: 16393 } }))
    expect(res).toEqual({ status: 'created', language: created })
    expect(rest.createLanguage).toHaveBeenCalledWith('B', 'S', { baseLanguageLcid: 16393, name: 'English (India)' })
  })

  it('throws when the base is missing and no lcid is provided to add it', async () => {
    const rest = { createLanguage: vi.fn() }
    await expect(ensureBaseLanguage(rest, ARGS({ entry: { name: 'English (India)' } }))).rejects.toThrow(
      /not found.*no LCID/i,
    )
    expect(rest.createLanguage).not.toHaveBeenCalled()
  })

  it('throws if a newly added base has no abbreviation to derive a username from', async () => {
    const rest = { createLanguage: vi.fn(async () => ({ name: 'English (India)', lcid: 16393, baseLanguageLcid: 16393 })) }
    await expect(ensureBaseLanguage(rest, ARGS({ languages: [], entry: { name: 'English (India)', lcid: 16393 } }))).rejects.toThrow(
      /no languageAbbreviation/,
    )
  })
})
