import { describe, it, expect } from 'vitest'
import { sanitizeTableValue } from '../markdown-sanitizer.mjs'
import { escapeCell } from '../report-columns.mjs'

describe('sanitizeTableValue vs escapeCell comparison', () => {
  it('should compare removal vs escaping approaches for pipe characters', () => {
    const input = 'job|name|with|pipes'

    // Our new approach: remove pipes entirely
    expect(sanitizeTableValue(input)).toBe('jobnamewithpipes')

    // Existing approach: escape pipes with backslash
    expect(escapeCell(input)).toBe('job\\|name\\|with\\|pipes')
  })

  it('should compare removal vs replacement approaches for newlines', () => {
    const input = 'job\nname\nwith\nnewlines'

    // Our new approach: remove newlines entirely
    expect(sanitizeTableValue(input)).toBe('jobnamewithnewlines')

    // Existing approach: replace newlines with spaces
    expect(escapeCell(input)).toBe('job name with newlines')
  })

  it('should handle mixed injection attempt comparison', () => {
    const maliciousInput = 'evil|job\nname| ![hack](http://evil.com) |'

    // Our approach: complete removal of dangerous characters
    expect(sanitizeTableValue(maliciousInput)).toBe('eviljobname ![hack](http://evil.com) ')

    // Existing approach: escaping/replacement preserves content
    expect(escapeCell(maliciousInput)).toBe('evil\\|job name\\| ![hack](http://evil.com) \\|')
  })

  it('should demonstrate why removal is safer than escaping for table structure', () => {
    // This input could still potentially cause issues with escaped pipes in some markdown parsers
    const edgeCaseInput = 'job\\|name|still|dangerous'

    // Our approach: removes all pipes regardless of existing escaping
    expect(sanitizeTableValue(edgeCaseInput)).toBe('job\\namestilldangerous')

    // Existing approach: might double-escape or create confusion
    expect(escapeCell(edgeCaseInput)).toBe('job\\\\|name\\|still\\|dangerous')
  })
})