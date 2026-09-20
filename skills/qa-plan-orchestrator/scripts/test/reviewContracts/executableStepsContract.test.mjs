import { describe, it, expect } from 'vitest'
import {
  validateExecutableSteps,
  validateInternalStateInvariants,
  validateXMindMarkHierarchy,
  validateNoDraftUsageSection,
} from '../../lib/reviewContracts/executableStepsContract.mjs'

// Focused unit tests for the executable-steps contract extracted from
// qaPlanValidators.mjs in Batch 3B (was the 54-line validateExecutableSteps).
// Imported from physical home, not the facade.

const VALID_DRAFT = `
- Topic
    - Main behavior
        - <P1> Do the thing
            - Open the named report and choose the documented menu command.
                - The expected result renders correctly.
`

describe('validateExecutableSteps', () => {
  it('passes a well-formed nested XMindMark bullet structure', () => {
    expect(validateExecutableSteps(VALID_DRAFT).ok).toBe(true)
  })

  it('rejects legacy Setup:/Action:/Expected: labels', () => {
    const result = validateExecutableSteps('- Setup: do a thing\n    - Action: click it\n        - Expected: it works')
    expect(result.failures.some((f) => f.includes('Setup sections are not allowed'))).toBe(true)
    expect(result.failures.some((f) => f.includes('Legacy Action:/Expected:'))).toBe(true)
  })

  it('does not reject ordinary prose that merely mentions an expected result', () => {
    const result = validateExecutableSteps([
      '- Delivery',
      '    - Contract behavior',
      '        * <P1> preserve the contract',
      '            - Read the documented expected-result note.',
      '                - The rendered value matches the note labelled Expected: in the source.',
    ].join('\n'))
    expect(result.failures).not.toContain('Legacy Action:/Expected: labels are not allowed in script-driven XMindMark plans.')
  })

  it('flags banned vague phrases', () => {
    const result = validateExecutableSteps('verify correct behavior')
    expect(result.failures.some((f) => f.includes('Banned vague phrase found'))).toBe(true)
  })

  it('does not flag an allow-listed product name at action-step depth', () => {
    const draft = `
- Topic
    - Mobile behavior
        - <P1> Sign in to Library Mobile on iPhone as the owner.
            - Open Library Mobile and sign in as the owner.
                - The expected result renders correctly.
`
    const camelFailures = validateExecutableSteps(draft).failures.filter((f) => f.includes('Implementation-heavy wording'))
    expect(camelFailures).toEqual([])
  })
})

describe('validateInternalStateInvariants', () => {
  it('is a no-op when no design vocabulary is supplied', () => {
    expect(validateInternalStateInvariants('anything').ok).toBe(true)
  })

  it('warns (not fails) when a vocabulary token is missing from the draft', () => {
    const result = validateInternalStateInvariants('draft text', { designVocab: new Set(['MissingToken']) })
    expect(result.ok).toBe(true)
    expect(result.warnings.some((w) => w.includes('MissingToken'))).toBe(true)
  })
})

describe('validateXMindMarkHierarchy', () => {
  it('requires at least two top-level nodes and nested children', () => {
    const result = validateXMindMarkHierarchy('Central Topic\n- Only one top layer')
    expect(result.failures).toContain('XMindMark hierarchy must contain at least two top-level category nodes.')
    expect(result.failures).toContain('XMindMark hierarchy must contain nested child nodes.')
  })
})

describe('validateNoDraftUsageSection', () => {
  it('rejects a draft that contains ## Usage', () => {
    expect(validateNoDraftUsageSection('## Usage\nsome text').ok).toBe(false)
  })

  it('passes a draft without ## Usage', () => {
    expect(validateNoDraftUsageSection('## Other Section').ok).toBe(true)
  })
})
