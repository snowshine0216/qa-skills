// skills/library-language-users/scripts/test/config.test.mjs
import { describe, it, expect, afterAll } from 'vitest'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseLanguageConfig, loadLanguageConfig, parseCliLanguages } from '../lib/config.mjs'

describe('parseLanguageConfig', () => {
  it('normalizes a string entry to {name}', () => {
    expect(parseLanguageConfig('{"languages":["English (India)"]}')).toEqual([{ name: 'English (India)' }])
  })

  it('normalizes a number entry to {lcid}', () => {
    expect(parseLanguageConfig({ languages: [16393] })).toEqual([{ lcid: 16393 }])
  })

  it('keeps a {name, lcid} entry (the addable form)', () => {
    expect(parseLanguageConfig({ languages: [{ name: 'English (India)', lcid: 16393 }] })).toEqual([
      { name: 'English (India)', lcid: 16393 },
    ])
  })

  it('throws on invalid JSON', () => {
    expect(() => parseLanguageConfig('{nope')).toThrow(/Invalid language config JSON/)
  })

  it('throws when languages is missing or empty', () => {
    expect(() => parseLanguageConfig('{"languages":[]}')).toThrow(/non-empty "languages" array/)
    expect(() => parseLanguageConfig('{}')).toThrow(/non-empty "languages" array/)
  })

  it('throws when an entry has neither a name nor an lcid', () => {
    expect(() => parseLanguageConfig({ languages: [{ foo: 1 }] })).toThrow(/name \(string\).*LCID \(number\)/)
  })
})

describe('parseCliLanguages', () => {
  it('parses comma-separated "name:lcid" and bare-name tokens', () => {
    expect(parseCliLanguages('English (India):16393, Chinese (Simplified)')).toEqual([
      { name: 'English (India)', lcid: 16393 },
      { name: 'Chinese (Simplified)' },
    ])
  })

  it('treats an all-digit token as an LCID', () => {
    expect(parseCliLanguages('2052')).toEqual([{ lcid: 2052 }])
  })
})

describe('loadLanguageConfig', () => {
  const dir = mkdtempSync(join(tmpdir(), 'llu-config-'))
  afterAll(() => rmSync(dir, { recursive: true, force: true }))

  it('reads and parses a config file', () => {
    const p = join(dir, 'languages.json')
    writeFileSync(p, '{"languages":[{"name":"English (India)","lcid":16393}]}')
    expect(loadLanguageConfig(p)).toEqual([{ name: 'English (India)', lcid: 16393 }])
  })
})
