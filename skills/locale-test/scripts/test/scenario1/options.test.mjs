import { describe, expect, it } from 'vitest'
import {
  parseScenario1Options,
  selectScenario1Locales,
} from '../../lib/scenario1/options.mjs'

const locales = [
  { locale: 'en-US', language: 'English (United States)' },
  { locale: 'zh-CN', language: 'Chinese (Simplified)' },
]

describe('parseScenario1Options', () => {
  it('reads CLI options and lets them override environment defaults', () => {
    expect(parseScenario1Options([
      '--locale', 'en-US',
      '--config', '/tmp/cli-locales.json',
      '--output-root', '/tmp/cli-output',
    ], {
      LOCALE_TEST_LOCALE: 'zh-CN',
      LOCALE_TEST_CONFIG: '/tmp/env-locales.json',
      LOCALE_TEST_OUTPUT_ROOT: '/tmp/env-output',
    })).toEqual({
      locale: 'en-US',
      configPath: '/tmp/cli-locales.json',
      outputRoot: '/tmp/cli-output',
      help: false,
    })
  })

  it('reads equivalent environment options', () => {
    expect(parseScenario1Options([], {
      LOCALE_TEST_LOCALE: 'zh-CN',
      LOCALE_TEST_CONFIG: '/tmp/env-locales.json',
      LOCALE_TEST_OUTPUT_ROOT: '/tmp/env-output',
    })).toEqual({
      locale: 'zh-CN',
      configPath: '/tmp/env-locales.json',
      outputRoot: '/tmp/env-output',
      help: false,
    })
  })

  it.each([
    [['--config', 'relative.json'], '--config must be an absolute path'],
    [['--output-root', 'relative-output'], '--output-root must be an absolute path'],
    [['--locale'], '--locale requires a value'],
    [['--unknown'], 'Unknown option: --unknown'],
  ])('rejects invalid arguments %j', (args, message) => {
    expect(() => parseScenario1Options(args, {})).toThrow(message)
  })
})

describe('selectScenario1Locales', () => {
  it('returns all configured locales when no locale is requested', () => {
    expect(selectScenario1Locales(locales, null)).toEqual(locales)
  })

  it('selects exactly one locale by exact code', () => {
    expect(selectScenario1Locales(locales, 'en-US')).toEqual([locales[0]])
  })

  it('rejects unknown and case-mismatched locale codes', () => {
    expect(() => selectScenario1Locales(locales, 'EN-us')).toThrow('Unknown locale: EN-us')
    expect(() => selectScenario1Locales(locales, 'fr-FR')).toThrow('Unknown locale: fr-FR')
  })
})
