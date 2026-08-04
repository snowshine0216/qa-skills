import { describe, it, expect } from 'vitest'
import { BANNED_VAGUE_PHRASES, GENERIC_EXPECTED_RESULT_PHRASES, PINNED_METADATA_GRAMMAR_RE } from '../../lib/reviewContracts/executableStepsWordingLists.mjs'
import { hasCamelCaseImplementationToken, hasAllCapsAcronymToken } from '../../lib/reviewContracts/executableStepsWordingLint.mjs'
import { validateExecutableSteps } from '../../lib/reviewContracts/executableStepsContract.mjs'

// Focused unit tests for the wording-lint leaves extracted from
// qaPlanValidators.mjs in Batch 3B. Imported from physical home, not the facade.

describe('executableStepsWordingLists', () => {
  it('lists the banned vague phrases used by validateExecutableSteps', () => {
    expect(BANNED_VAGUE_PHRASES).toContain('verify correct behavior')
  })

  it('lists the generic expected-result phrases', () => {
    expect(GENERIC_EXPECTED_RESULT_PHRASES).toContain('works correctly')
  })
})

describe('executableStepsWordingLint', () => {
  it('does not flag an allow-listed product name like iPhone', () => {
    expect(hasCamelCaseImplementationToken('- Sign in on iPhone')).toBe(false)
  })

  it('does not flag the MicroStrategy iServer product name', () => {
    expect(hasCamelCaseImplementationToken('- Compare iServer and Web server versions')).toBe(false)
  })

  it('flags a genuine camelCase implementation identifier', () => {
    expect(hasCamelCaseImplementationToken('- Call saveStateToLocalStorage')).toBe(true)
  })

  it('flags an all-caps acronym token with no design vocabulary supplied', () => {
    expect(hasAllCapsAcronymToken('- Inspect the DOM node')).toBe(true)
  })
})

// Task 3 (checklist 4, upstream fixture capability grammar, fix B1/B2):
// `Fixture:` / `Provides fixture capabilities:` / `Requires fixture
// capabilities:` are a third pinned-declaration-line family, same class as
// `Iterates:`/`Applies to:` (item 005) — never prose action steps. Their
// token grammar lives in lib/fixture-capabilities.mjs; this exemption only
// recognizes the declaration line SHAPE so the wording lint skips it.
describe('PINNED_METADATA_GRAMMAR_RE — fixture capability annotation exemption (Task 3, C4)', () => {
  it('matches a Fixture: declaration bullet', () => {
    expect(PINNED_METADATA_GRAMMAR_RE.test('        - Fixture: FX_ColumnAxis')).toBe(true)
  })

  it('matches a Provides fixture capabilities: bullet', () => {
    expect(PINNED_METADATA_GRAMMAR_RE.test('        - Provides fixture capabilities: column-axis; axis-cardinality=2')).toBe(true)
  })

  it('matches a Requires fixture capabilities: bullet', () => {
    expect(PINNED_METADATA_GRAMMAR_RE.test('        - Requires fixture capabilities: column-axis; axis-cardinality>=2')).toBe(true)
  })

  it('still matches the pre-existing Iterates:/Applies to: forms (no regression)', () => {
    expect(PINNED_METADATA_GRAMMAR_RE.test('        - Iterates: metric-data-type-rows = DateTime')).toBe(true)
    expect(PINNED_METADATA_GRAMMAR_RE.test('        - Applies to: Library-Report/authoring')).toBe(true)
  })

  it('does not match a prose step merely mentioning "Requires fixture capabilities" mid-sentence', () => {
    expect(PINNED_METADATA_GRAMMAR_RE.test('        - Open the Requires fixture capabilities: panel')).toBe(false)
  })
})

describe('validateExecutableSteps — fixture capability annotation exemption end-to-end (Task 3, C4)', () => {
  const mkDraftWithMeta = (metaLine) => `
- Topic
    * <P1> Sort a metric on the column axis
        ${metaLine}
            - Open the Advanced Sort editor.
                - The dialog lists the metric.
`

  it('does not flag an all-caps acronym token (SDK) on a Requires fixture capabilities: line', () => {
    const result = validateExecutableSteps(mkDraftWithMeta('- Requires fixture capabilities: axis-cardinality>=2; SDK'))
    const failures = result.failures.filter((f) => f.includes('Implementation-heavy wording'))
    expect(failures).toEqual([])
  })

  it('does not flag a Provides fixture capabilities: line carrying an implementation-shaped token', () => {
    const result = validateExecutableSteps(mkDraftWithMeta('- Provides fixture capabilities: column-axis; SDK'))
    const failures = result.failures.filter((f) => f.includes('Implementation-heavy wording'))
    expect(failures).toEqual([])
  })

  it('does not flag a bare Fixture: declaration line', () => {
    const result = validateExecutableSteps(mkDraftWithMeta('- Fixture: FX_ColumnAxis'))
    const failures = result.failures.filter((f) => f.includes('Implementation-heavy wording'))
    expect(failures).toEqual([])
  })

  it('REGRESSION: still flags camelCase jargon on a genuine action step in the same scenario', () => {
    const result = validateExecutableSteps(mkDraftWithMeta('- Call saveStateToLocalStorage before sorting.'))
    const failures = result.failures.filter((f) => f.includes('Implementation-heavy wording'))
    expect(failures.length).toBeGreaterThan(0)
  })

  it('REGRESSION: a prose step merely mentioning "Requires fixture capabilities" mid-sentence is not exempt', () => {
    const result = validateExecutableSteps(mkDraftWithMeta('- Open the Requires fixture capabilities: panel and call saveStateToLocalStorage.'))
    const failures = result.failures.filter((f) => f.includes('Implementation-heavy wording'))
    expect(failures.length).toBeGreaterThan(0)
  })
})
