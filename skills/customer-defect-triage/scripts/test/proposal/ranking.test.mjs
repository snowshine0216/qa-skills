import { describe, expect, it } from 'vitest'
import { rankEligibleCandidates } from '../../lib/proposal/ranking.mjs'
import { candidate, evidenceHash, PCHEN, XUYIN, YAOLLI } from './fixtures.mjs'

const rank = (eligibleAccountIds, scoredCandidates) => rankEligibleCandidates({
  eligibleAccountIds,
  scoredOutput: { candidates: scoredCandidates },
})

describe('rankEligibleCandidates', () => {
  it('returns only issue-specific eligible roster account IDs', () => {
    const scored = [candidate(YAOLLI, 0.4), candidate(XUYIN, 0.8), candidate(PCHEN, 0.1)]
    const issueA = rank([XUYIN, YAOLLI, PCHEN], scored)
    const issueB = rank([YAOLLI], [candidate(YAOLLI, 0.4)])

    expect(issueA.status).toBe('valid')
    expect(issueA.candidates.map((row) => row.accountId)).toEqual([XUYIN, YAOLLI, PCHEN])
    expect(issueB.candidates.map((row) => row.accountId)).toEqual([YAOLLI])
    expect(issueA.candidates.every((row) => [XUYIN, YAOLLI, PCHEN].includes(row.accountId))).toBe(true)
  })

  it('keeps raw scores as scores and never labels them probabilities', () => {
    const ranking = rank([XUYIN], [candidate(XUYIN, 0.73)])

    expect(ranking.candidates).toEqual([{
      accountId: XUYIN, rawScore: 0.73, evidenceHash: evidenceHash(XUYIN),
    }])
    expect(ranking.candidates[0]).not.toHaveProperty('probability')
    expect(JSON.stringify(ranking)).not.toMatch(/probabilit/i)
  })

  it('does not repair non-roster output to a nearby name', () => {
    const ranking = rank([XUYIN], [{
      accountId: 'Xu Yin', rawScore: 0.99, evidenceHash: evidenceHash('nearby'),
      displayName: 'xuyin',
    }])

    expect(ranking).toMatchObject({ status: 'invalid', reason: 'non_roster_output', candidates: [] })
    expect(JSON.stringify(ranking)).not.toContain(XUYIN)
  })

  it('rejects a missing evidence hash without inventing one', () => {
    const ranking = rank([XUYIN], [{ accountId: XUYIN, rawScore: 0.8 }])

    expect(ranking).toMatchObject({ status: 'invalid', reason: 'missing_evidence', candidates: [] })
  })

  it('rejects invalid structured output', () => {
    expect(rankEligibleCandidates({
      eligibleAccountIds: [XUYIN],
      scoredOutput: { probability: 0.9, name: 'xuyin' },
    })).toMatchObject({ status: 'invalid', reason: 'invalid_structured_output', candidates: [] })
  })

  it('returns an immutable ranking snapshot', () => {
    const ranking = rank([XUYIN, YAOLLI], [candidate(YAOLLI, 0.2), candidate(XUYIN, 0.9)])

    expect(Object.isFrozen(ranking)).toBe(true)
    expect(Object.isFrozen(ranking.candidates)).toBe(true)
    expect(Object.isFrozen(ranking.candidates[0])).toBe(true)
  })
})
