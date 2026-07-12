import { describe, it, expect } from 'vitest'
import { validateWriteTargetCategory } from '../lib/applyGapFindingsToFs.mjs'

const withCat = (cat) => `---\npattern_id: xf_x\ntitle: T\ntarget_category: ${cat}\n---\nbody\n`

describe('validateWriteTargetCategory', () => {
  it('accepts a canonical category', () => {
    expect(validateWriteTargetCategory(withCat('Regression / Known Risks'))).toBeNull()
  })
  it('accepts cross-cut AC', () => {
    expect(validateWriteTargetCategory(withCat('cross-cut AC'))).toBeNull()
  })
  it('rejects a non-canonical category the gap-miner LLM might invent', () => {
    const err = validateWriteTargetCategory(withCat('Sort Behavior'))
    expect(err).toMatch(/unknown target_category Sort Behavior/)
  })
})
