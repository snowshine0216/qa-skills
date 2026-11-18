import { describe, it, expect } from 'vitest'
import { normalizeSpecPath } from '../../../lib/adapters/wdio-jenkins/specPath.mjs'

const FULL = 'specs/regression/reportEditor/reportDerivedElements/ReportEditor_derivedElements.spec.js'
const EXPECTED = `tests/wdio/${FULL}`

describe('normalizeSpecPath', () => {
  it.each([
    ['a Failed Detail spelling', FULL],
    ['a FAILED in chrome file URL', `file:///${FULL}`],
    ['an already repo-relative path', EXPECTED],
    ['a short Failed Spec Files spelling matched by suffix', 'reportDerivedElements/ReportEditor_derivedElements.spec.js'],
  ])('%s → one repo path under specRoot', (_, raw) => {
    expect(normalizeSpecPath(raw, 'tests/wdio', [FULL])).toBe(EXPECTED)
  })

  it('returns null for a short spelling with no known full path', () => {
    expect(normalizeSpecPath('other/X.spec.js', 'tests/wdio', [FULL])).toBeNull()
  })

  it('does not match a suffix that only ends inside a segment', () => {
    expect(normalizeSpecPath('Editor_derivedElements.spec.js', 'tests/wdio', [FULL])).toBeNull()
  })
})
