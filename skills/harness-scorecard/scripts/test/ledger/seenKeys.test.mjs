import { describe, expect, it } from 'vitest'
import { nextPresence } from '../../lib/ledger/seenKeys.mjs'

describe('nextPresence (catalog §6a)', () => {
  it.each([
    [null, { kind: 'listed' }, 'listed'],
    ['gone', { kind: 'listed' }, 'listed'],
    ['archived', { kind: 'listed' }, 'listed'],
    ['listed', { kind: 'missing-from-complete-search' }, 'gone'],
    ['gone', { kind: 'fetched', result: 'archived' }, 'archived'],
    ['gone', { kind: 'fetched', result: 'unreadable', projectReadable: true }, 'archived'],
    ['gone', { kind: 'fetched', result: 'unreadable', projectReadable: false }, 'gone'],
    ['gone', { kind: 'fetched', result: 'present-without-label' }, 'unlabelled'],
    ['gone', { kind: 'fetched', result: 'present-with-label' }, 'listed'],
  ])('%s + %o → %s', (current, observation, expected) => {
    expect(nextPresence(current, observation)).toBe(expected)
  })

  it('a partial or failed search never changes presence', () => {
    expect(nextPresence('listed', { kind: 'missing-from-partial-search' })).toBe('listed')
    expect(nextPresence('listed', { kind: 'search-failed' })).toBe('listed')
  })

  it('a key never seen cannot become gone or archived', () => {
    expect(nextPresence(null, { kind: 'missing-from-complete-search' })).toBe(null)
    expect(nextPresence(null, { kind: 'fetched', result: 'archived' })).toBe(null)
  })

  it('rejects an unknown observation kind', () => {
    expect(() => nextPresence('listed', { kind: 'guess' })).toThrow('UNKNOWN_OBSERVATION')
  })
})
