// Mirrored leaf test for scripts/lib/postValidate/reviewDispositionParsing.mjs
// — pure markdown parsing shared by postValidatePhase5a/5b/6 to read a
// round's terminal disposition (accept / return to a phase) out of a
// review/checkpoint delta document.
import { describe, it, expect } from 'vitest'
import { extractReturnToPhase, extractDisposition, extractSection } from '../../lib/postValidate/reviewDispositionParsing.mjs'

describe('extractSection', () => {
  it('returns the text between the named heading and the next ## heading', () => {
    const content = '## A\ncontent a\n\n## B\ncontent b\n'
    expect(extractSection(content, '## A')).toBe('content a')
    expect(extractSection(content, '## B')).toBe('content b')
  })

  it('returns "" when the heading is not present', () => {
    expect(extractSection('## Other\nx\n', '## Missing')).toBe('')
  })

  it('returns the rest of the document when the heading is the last section', () => {
    expect(extractSection('## Only\nlast section body\n', '## Only')).toBe('last section body')
  })
})

describe('extractDisposition', () => {
  it('finds "- accept" under the first heading that has it', () => {
    const content = '## Verdict After Refactor\nnothing here\n\n## Final Disposition\n- accept\n'
    expect(extractDisposition(content, ['## Verdict After Refactor', '## Final Disposition'])).toBe('accept')
  })

  it('finds "- return phase5a" as a disposition value', () => {
    const content = '## Final Disposition\n- return phase5a\n'
    expect(extractDisposition(content, ['## Final Disposition'])).toBe('return phase5a')
  })

  it('does not treat an unknown return target as a disposition', () => {
    const content = '## Final Disposition\n- return phase6\n'
    expect(extractDisposition(content, ['## Final Disposition'])).toBe('')
  })

  it('returns "" when no heading contains a recognized disposition bullet', () => {
    const content = '## Final Disposition\nThe draft is unacceptable, no bullet here.\n'
    expect(extractDisposition(content, ['## Final Disposition'])).toBe('')
  })
})

describe('extractReturnToPhase', () => {
  it('returns "phase5a" when the disposition is "return phase5a"', () => {
    const content = '## Final Disposition\n- return phase5a\n'
    expect(extractReturnToPhase(content, ['## Final Disposition'])).toBe('phase5a')
  })

  it('returns "phase5b" when the disposition is "return phase5b"', () => {
    const content = '## Final Disposition\n- return phase5b\n'
    expect(extractReturnToPhase(content, ['## Final Disposition'])).toBe('phase5b')
  })

  it('returns null on "accept" (no return target)', () => {
    const content = '## Final Disposition\n- accept\n'
    expect(extractReturnToPhase(content, ['## Final Disposition'])).toBeNull()
  })

  it('returns null when the heading is absent entirely', () => {
    expect(extractReturnToPhase('no headings here', ['## Final Disposition'])).toBeNull()
  })
})
