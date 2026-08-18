import { describe, expect, it } from 'vitest'
import {
  applyScenario2LocaleOverrides,
  parseScenario2Options,
  selectScenario2Locales,
} from '../lib/scenario2-options.mjs'

const locales = [
  { locale: 'en-US', user: 'administrator', pass: '1', url: 'https://old.example.com' },
  { locale: 'zh-CN', user: 'aexpm_zh-CN', pass: '1', url: 'https://old.example.com' },
]

describe('parseScenario2Options', () => {
  it('reads locale, config, output root, and headed mode from CLI parameters', () => {
    const options = parseScenario2Options([
      '--locale', 'en-US',
      '--config', '/tmp/locales.json',
      '--output-root', '/tmp/output',
      '--headed',
    ], {})

    expect(options).toMatchObject({
      locale: 'en-US',
      configPath: '/tmp/locales.json',
      outputRoot: '/tmp/output',
      headless: false,
    })
  })

  it('defaults to headless and reads supported environment overrides', () => {
    const options = parseScenario2Options([], {
      LOCALE_TEST_LOCALE: 'zh-CN',
      LOCALE_TEST_CONFIG: '/tmp/env-locales.json',
      LOCALE_TEST_OUTPUT_ROOT: '/tmp/env-output',
      LOCALE_TEST_USER: 'env-user',
      LOCALE_TEST_PASS: 'env-pass',
      LOCALE_TEST_URL: 'https://env.example.com',
    })

    expect(options).toMatchObject({
      locale: 'zh-CN',
      configPath: '/tmp/env-locales.json',
      outputRoot: '/tmp/env-output',
      headless: true,
      user: 'env-user',
      pass: 'env-pass',
      url: 'https://env.example.com',
    })
  })

  it('lets CLI browser mode override the environment', () => {
    const options = parseScenario2Options(['--headless'], { LOCALE_TEST_HEADLESS: 'false' })

    expect(options.headless).toBe(true)
  })
})

describe('Scenario 2 locale selection', () => {
  it('selects exactly one requested locale', () => {
    expect(selectScenario2Locales(locales, 'en-US')).toEqual([locales[0]])
  })

  it('rejects an unknown locale', () => {
    expect(() => selectScenario2Locales(locales, 'fr-FR')).toThrow(/Unknown locale/)
  })

  it('applies user overrides only to a single selected locale', () => {
    const [selected] = applyScenario2LocaleOverrides([locales[0]], {
      user: 'override-user',
      pass: 'override-pass',
      url: 'https://override.example.com',
    })

    expect(selected).toMatchObject({
      user: 'override-user',
      pass: 'override-pass',
      url: 'https://override.example.com',
    })
    expect(locales[0].user).toBe('administrator')
  })

  it('rejects ambiguous user overrides for multiple locales', () => {
    expect(() => applyScenario2LocaleOverrides(locales, { user: 'override-user' }))
      .toThrow(/single locale/)
  })
})
