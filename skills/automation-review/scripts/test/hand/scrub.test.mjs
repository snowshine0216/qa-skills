import { describe, expect, it } from 'vitest'
import { scrubHand } from '../../lib/hand/scrub.mjs'

describe('scrubHand', () => {
  it('replaces long secrets anywhere and short ones only as whole tokens', () => {
    const out = scrubHand({ notes: 'pw q7z, not q7zz or aq7z; Long-Secret-1x inside', list: ['q7z'] }, ['q7z', 'Long-Secret-1'])
    expect(out).toEqual({ notes: 'pw (secret), not q7zz or aq7z; (secret)x inside', list: ['(secret)'] })
  })

  it('handles regex characters in a short secret and ignores an empty one', () => {
    expect(scrubHand('typed a.b then axb', ['a.b', ''])).toBe('typed (secret) then axb')
  })
})
