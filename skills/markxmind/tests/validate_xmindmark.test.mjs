import { describe, it, expect } from 'vitest'
import { validate } from '../scripts/validate_xmindmark.mjs'

describe('validate', () => {
  it('returns no errors for valid XMindMark', () => {
    const result = validate('Central Topic\n- Main Branch\n    - Sub Topic')
    expect(result.errors).toHaveLength(0)
  })

  it('errors when no central topic on first line', () => {
    const result = validate('- Main Branch')
    expect(result.errors.some(e => /central/i.test(e.msg))).toBe(true)
  })

  it('is deterministic', () => {
    const input = 'Topic\n- A\n- B'
    expect(validate(input)).toEqual(validate(input))
  })
})
