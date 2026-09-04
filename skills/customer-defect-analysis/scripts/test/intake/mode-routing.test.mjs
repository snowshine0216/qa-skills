import { describe, expect, it } from 'vitest'
import { decideIntakeMode, validateCapturedEvidenceLocators } from '../../lib/intake/mode-routing.mjs'

describe('decideIntakeMode', () => {
  it.each([
    ['configuration', { configuration: ['ticket/description.md'] }],
    ['mobile', { platform: ['ticket/attachments/101-device-video.mp4'], mobile: ['ticket/description.md'] }],
  ])('routes %s evidence to artifact-only', (_name, signals) => {
    expect(decideIntakeMode({ signals })).toMatchObject({
      mode: 'artifact-only',
      evidence: signals,
      ambiguity: [],
    })
  })

  it('routes an ordinary web case to reproduce-and-diagnose', () => {
    expect(decideIntakeMode({ signals: { web: ['ticket/description.md'] } })).toMatchObject({
      mode: 'reproduce-and-diagnose', ambiguity: [],
    })
  })

  it.each([
    ['configuration', 'ticket/description.md'],
    ['mobile', { locator: 'ticket/description.md' }],
    ['web', 42],
  ])('rejects a scalar or malformed %s evidence value', (name, evidence) => {
    const signals = { [name]: evidence }

    expect(validateCapturedEvidenceLocators({ signals })).toEqual({
      valid: false,
      errors: [`${name} evidence must be an array of captured locators`],
    })
    expect(() => decideIntakeMode({ signals })).toThrow(
      `${name} evidence must be an array of captured locators`,
    )
  })

  it('keeps contradictory classification evidence explicit while preserving the safe skip', () => {
    const decision = decideIntakeMode({
      signals: { configuration: ['ticket/description.md'], web: ['ticket/comments.md'] },
    })

    expect(decision).toMatchObject({ mode: 'artifact-only', evidence: expect.any(Object) })
    expect(decision.ambiguity).toContain('configuration/mobile evidence conflicts with ordinary web reproduction evidence')
    expect(decision.rationale).toMatch(/in-house reproduction is skipped/i)
  })

  it.each([
    ['', 'blank locator'],
    ['unknown', 'placeholder'],
    ['The ticket says it is mobile.', 'uncaptured prose'],
  ])('does not route artifact-only from invalid configuration evidence: %s', (evidence, reason) => {
    const decision = decideIntakeMode({ signals: { configuration: [evidence] } })

    expect(decision.mode).toBe('reproduce-and-diagnose')
    expect(decision.ambiguity).toContain(`configuration evidence contains ${reason}`)
  })

  it.each([
    ['../ticket/description.md', 'traversal locator'],
    ['/ticket/description.md', 'absolute locator'],
    ['https://jira.example/attachment/101', 'URL-only locator'],
    ['ticket/../description.md', 'traversal locator'],
  ])('rejects non-run-root configuration locator: %s', (locator, reason) => {
    const signals = { configuration: [locator] }

    expect(validateCapturedEvidenceLocators({ signals })).toEqual({
      valid: false,
      errors: [`configuration evidence contains ${reason}`],
    })
    expect(decideIntakeMode({ signals })).toMatchObject({
      mode: 'reproduce-and-diagnose',
      ambiguity: [`configuration evidence contains ${reason}`],
    })
  })
})
