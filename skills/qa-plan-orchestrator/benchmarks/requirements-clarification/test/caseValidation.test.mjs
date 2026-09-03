import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { SHIPPED_FAMILIES, validateCases } from '../lib/caseValidation.mjs'

const cases = JSON.parse(
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../cases.json'), 'utf8'),
).cases

describe('SHIPPED_FAMILIES', () => {
  it('is exactly the shipped family ids', () => {
    expect([...SHIPPED_FAMILIES]).toEqual([
      'clear-source-closed',
      'requirement-gap-core',
      'contradictory-evidence',
      'observation-cannot-close',
      'extra-implication',
      'in-menu-applicability',
      'non-blocking-kinds',
      'unconfirmed-provisional',
      'inline-one',
      'workbook-many',
      'partial-open',
      'unknown-reject-invalid',
      'vacated-sibling',
      'stale-rearm',
      'tamper-wrong-round',
      'recapture-fail-restore',
      'phase-order-after-2.5',
      'reask',
      'zero-question-closure',
      'covering-trace',
      'overlay-out-of-scope',
      'simplified-no-exec-contract',
      'legacy-absence',
      'present-invalid-never-fallback',
      'execution-mode-off-still-clarifies',
    ])
  })
})

describe('validateCases', () => {
  it('accepts the committed cases.json', () => {
    expect(validateCases(cases)).toEqual({ ok: true, errors: [] })
  })

  it('fails when family requirement-gap-core is dropped', () => {
    const mutated = cases.filter((kase) => kase.family !== 'requirement-gap-core')
    const result = validateCases(mutated)
    expect(result.ok).toBe(false)
    expect(result.errors.join('\n')).toMatch(/requirement-gap-core/)
  })

  it('fails when the still-shows pin is dropped', () => {
    const mutated = cases.filter((kase) => kase.pin !== 'still-shows')
    const result = validateCases(mutated)
    expect(result.ok).toBe(false)
    expect(result.errors.join('\n')).toMatch(/still-shows/)
  })

  it('fails when required observation-cannot-close or extra-implication-drop pins are dropped', () => {
    const withoutObservation = cases.filter((kase) => kase.pin !== 'observation-cannot-close')
    const withoutDrop = cases.filter((kase) => kase.pin !== 'extra-implication-drop')
    expect(validateCases(withoutObservation).ok).toBe(false)
    expect(validateCases(withoutObservation).errors.join('\n')).toMatch(/observation-cannot-close/)
    expect(validateCases(withoutDrop).ok).toBe(false)
    expect(validateCases(withoutDrop).errors.join('\n')).toMatch(/extra-implication-drop/)
  })

  it('fails when the zero-question-closure pin is dropped', () => {
    const mutated = cases.filter((kase) => kase.pin !== 'zero-question-closure')
    const result = validateCases(mutated)
    expect(result.ok).toBe(false)
    expect(result.errors.join('\n')).toMatch(/zero-question-closure/)
  })

  it('fails when the present-invalid-never-fallback pin is dropped', () => {
    const mutated = cases.filter((kase) => kase.pin !== 'present-invalid-never-fallback')
    const result = validateCases(mutated)
    expect(result.ok).toBe(false)
    expect(result.errors.join('\n')).toMatch(/present-invalid-never-fallback/)
  })

  it('fails when the tamper-wrong-round pin is dropped', () => {
    const mutated = cases.filter((kase) => kase.pin !== 'tamper-wrong-round')
    const result = validateCases(mutated)
    expect(result.ok).toBe(false)
    expect(result.errors.join('\n')).toMatch(/tamper-wrong-round/)
  })

  it('does not mutate the cases array', () => {
    const copy = cases.map((kase) => ({ ...kase }))
    validateCases(copy)
    expect(copy).toEqual(cases.map((kase) => ({ ...kase })))
  })
})
