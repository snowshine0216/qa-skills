import { describe, it, expect } from 'vitest'
import { buildInputPrompt } from '../lib/build-input-prompt.mjs'

describe('buildInputPrompt', () => {
  const locale = {
    locale: 'nl-BE',
    language: 'Dutch (Belgium)',
    numberFormat: '1.234.567,89',
    datetimeFormat1: 'd/MM/yyyy H:mm:ss',
  }

  it('includes locale code in prompt', () => {
    const prompt = buildInputPrompt(locale)
    expect(prompt).toContain('nl-BE')
  })

  it('includes language name in prompt', () => {
    const prompt = buildInputPrompt(locale)
    expect(prompt).toContain('Dutch (Belgium)')
  })

  it('includes number and datetime format patterns', () => {
    const prompt = buildInputPrompt(locale)
    expect(prompt).toContain('1.234.567,89')
    expect(prompt).toContain('d/MM/yyyy H:mm:ss')
  })

  it('requests JSON output with numberValue and datetimeValue keys only', () => {
    const prompt = buildInputPrompt(locale)
    expect(prompt).toContain('numberValue')
    expect(prompt).toContain('datetimeValue')
    expect(prompt).not.toContain('dateValue')
    expect(prompt).toContain('JSON')
  })

  it('fixes the datetime to May 15 2022 9:01:15 PM', () => {
    const prompt = buildInputPrompt(locale)
    expect(prompt).toContain('May 15, 2022 9:01:15 PM')
  })
})
