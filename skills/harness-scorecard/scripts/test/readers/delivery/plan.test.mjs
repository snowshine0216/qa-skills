import { describe, expect, it } from 'vitest'
import { deliveryPlan, releaseArgError, storedReleaseDate } from '../../../lib/readers/delivery/plan.mjs'

const stored = (release, releaseDate) => ({ lane: 'delivery-feature', facts: { release, releaseDate } })
const inputs = (tracked, config = { owners: ['5c6689ca27daf22edc5dc5be'] }) => ({ config, configErrors: config ? [] : ['owners'], tracked })

describe('releaseArgError: --release must be well formed and tracked', () => {
  it('no --release is fine; a malformed one is BAD_RELEASE; an untracked one is RELEASE_NOT_TRACKED', () => {
    expect(releaseArgError(undefined, inputs(['26.12']))).toBe(null)
    expect(releaseArgError('26.12', inputs(['26.12']))).toBe(null)
    expect(releaseArgError('26.12 OR 1=1', inputs(['26.12']))).toBe('BAD_RELEASE')
    expect(releaseArgError('27.1', inputs(['26.12']))).toBe('RELEASE_NOT_TRACKED')
  })

  it('with an invalid config the tracked list is unknown: the delivery receipt reports CONFIG_INVALID instead', () => {
    expect(releaseArgError('27.1', inputs([], null))).toBe(null)
  })
})

describe('storedReleaseDate', () => {
  it('reads facts.releaseDate of that release\'s stored delivery-feature rows', () => {
    const rows = [stored('27.1', '2027-03-15'), { lane: 'feature', facts: { release: '26.12', releaseDate: '2020-01-01' } }, stored('26.12', null), stored('26.12', '2026-12-15')]
    expect(storedReleaseDate(rows, '26.12')).toBe('2026-12-15')
    expect(storedReleaseDate(rows, '27.2')).toBe(null)
  })
})

describe('deliveryPlan: which releases a collect reads', () => {
  const rows = [stored('26.12', '2026-08-01'), stored('27.1', '2027-03-15')]

  it('skips a release frozen 90 days after its stored release date, and lists it in notes', () => {
    expect(deliveryPlan({ inputs: inputs(['26.12', '27.1']), storedRows: rows, asOf: '2026-11-24' })).toEqual({
      read: ['27.1'], skipped: [{ release: '26.12', releaseDate: '2026-08-01', reason: 'frozen' }],
      receiptIds: ['delivery@27.1'], configErrors: [],
    })
  })

  it('--refresh re-reads a frozen release; --release reads only that one', () => {
    expect(deliveryPlan({ inputs: inputs(['26.12', '27.1']), storedRows: rows, asOf: '2026-11-24', refresh: true }).read).toEqual(['26.12', '27.1'])
    expect(deliveryPlan({ inputs: inputs(['26.12', '27.1']), storedRows: rows, asOf: '2026-11-24', only: '26.12', refresh: true }).read).toEqual(['26.12'])
  })

  it('a release never read before (no release date) is never frozen', () => {
    expect(deliveryPlan({ inputs: inputs(['26.12']), storedRows: [], asOf: '2030-01-01' }).read).toEqual(['26.12'])
  })

  it('an invalid config reads nothing and names one receipt for the error', () => {
    expect(deliveryPlan({ inputs: inputs([], null), storedRows: [], asOf: '2026-11-24' })).toEqual({ read: [], skipped: [], receiptIds: ['delivery'], configErrors: ['owners'] })
    expect(deliveryPlan({ inputs: inputs([], null), storedRows: [], asOf: '2026-11-24', only: '26.12' }).receiptIds).toEqual(['delivery@26.12'])
  })
})
