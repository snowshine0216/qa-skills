import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { deriveTriage } from '../lib/triage-reducer.mjs'
import { observation, observations } from './triage-fixtures.mjs'

describe('deriveTriage', () => {
  it('retains human confirmation and automation blockage without treating it as non-reproduction', () => {
    const result = deriveTriage([
      observation({ evidenceId: 'human', outcome: 'confirmed' }),
      observation({ evidenceId: 'gamma', authorKind: 'automation', outcome: 'environment_blocked', createdAt: '2026-08-10T00:01:00.000Z' }),
    ])
    expect(result).toMatchObject({ reproductionState: 'confirmed', informationState: 'blocked', evidenceRefs: ['human', 'gamma'], contradictions: [] })
  })

  it('matches all six approved literal adjudications without losing human evidence', () => {
    const adjudications = JSON.parse(readFileSync(new URL('./fixtures/golden-adjudications.json', import.meta.url)))
    const results = adjudications.map(({ expected, observations: input }) => ({ expected, triage: deriveTriage(input), input }))
    const goldenMatchRate = results.filter(({ expected, triage }) =>
      triage.reproductionState === expected.reproductionState && triage.informationState === expected.informationState &&
      JSON.stringify(triage.evidenceRefs) === JSON.stringify(expected.evidenceRefs)).length / results.length
    const lostHumanObservationCount = results.reduce((count, { input, triage }) => count + input
      .filter(({ authorKind }) => authorKind === 'human').filter(({ evidenceId }) => !triage.evidenceRefs.includes(evidenceId)).length, 0)
    expect(goldenMatchRate).toBe(1)
    expect(lostHumanObservationCount).toBe(0)
    const gamma = results[0].triage.observations.find(({ evidenceId }) => evidenceId === '10880-gamma')
    expect(gamma).toMatchObject({ authorKind: 'automation', outcome: 'root_cause_identified' })
  })

  it('keeps different-environment human conclusions environment-specific', () => {
    const result = deriveTriage(observations(
      { outcome: 'confirmed', environment: 'MCG' },
      { outcome: 'not_reproduced', environment: 'vRA' },
    ))
    expect(result).toMatchObject({ reproductionState: 'environment_specific', contradictions: [], evidenceRefs: ['e1', 'e2'] })
  })

  it('reports same-environment human and automation disagreement body-free', () => {
    const result = deriveTriage(observations(
      { outcome: 'confirmed' },
      { outcome: 'not_reproduced', authorKind: 'automation', createdAt: '2026-08-10T00:01:00.000Z' },
    ))
    expect(result).toMatchObject({ reproductionState: 'conflicting', contradictions: [{ environment: 'customer', outcomes: ['confirmed', 'not_reproduced'], authorKinds: ['automation', 'human'], evidenceRefs: ['e1', 'e2'] }] })
  })

  it('lets a later timestamped human correction resolve earlier history', () => {
    const result = deriveTriage(observations(
      { outcome: 'not_reproduced' },
      { outcome: 'confirmed', createdAt: '2026-08-10T00:01:00.000Z' },
    ))
    expect(result).toMatchObject({ reproductionState: 'confirmed', contradictions: [] })
  })

  it('does not treat missing timestamps as later corrections', () => {
    const result = deriveTriage(observations(
      { outcome: 'not_reproduced', createdAt: null },
      { outcome: 'confirmed', createdAt: null },
    ))
    expect(result).toMatchObject({ reproductionState: 'conflicting', contradictions: [expect.any(Object)] })
  })

  it('retains repeated evidence observations while emitting each reference once', () => {
    const result = deriveTriage([
      observation({ evidenceId: 'comment-1', outcome: 'not_reproduced' }),
      observation({ evidenceId: 'comment-1', outcome: 'confirmed', createdAt: '2026-08-10T00:01:00.000Z' }),
    ])
    expect(result).toMatchObject({ reproductionState: 'confirmed', evidenceRefs: ['comment-1'] })
    expect(result.observations).toHaveLength(2)
  })

  it('canonicalizes repeated-evidence ties independently of input order', () => {
    const human = observation({ evidenceId: 'comment-1', authorKind: 'human', outcome: 'confirmed' })
    const automation = observation({ evidenceId: 'comment-1', authorKind: 'automation', outcome: 'not_reproduced' })
    const first = deriveTriage([human, automation])
    const second = deriveTriage([automation, human])
    expect(first).toEqual(second)
    expect(first.observations).toEqual([automation, human])
    expect(first.evidenceRefs).toEqual(['comment-1'])
  })

  it('uses code-unit evidence ordering for shuffled equal and unknown timestamps', () => {
    const result = deriveTriage([
      observation({ evidenceId: 'null-a', createdAt: null }),
      observation({ evidenceId: 'ä', createdAt: '2026-08-10T00:00:00.000Z' }),
      observation({ evidenceId: 'a', createdAt: '2026-08-10T00:00:00.000Z' }),
      observation({ evidenceId: 'null-A', createdAt: null }),
      observation({ evidenceId: 'A', createdAt: '2026-08-10T00:00:00.000Z' }),
    ])
    expect(result.evidenceRefs).toEqual(['A', 'a', 'ä', 'null-A', 'null-a'])
  })

  it('resolves information only with a later provided observation in the same environment', () => {
    const resolved = deriveTriage(observations(
      { outcome: 'information_requested' },
      { outcome: 'information_provided', createdAt: '2026-08-10T00:01:00.000Z' },
    ))
    const pending = deriveTriage(observations({ outcome: 'information_requested', createdAt: null }))
    expect(resolved.informationState).toBe('ready')
    expect(pending.informationState).toBe('needs_information')
  })

  it('rejects duplicate or unsafe observations and returns an immutable snapshot', () => {
    expect(() => deriveTriage([observation({ excerpt: 'body: raw' })])).toThrow('INVALID_COMMENT_OBSERVATIONS')
    expect(() => deriveTriage([null])).toThrow('INVALID_COMMENT_OBSERVATIONS')
    expect(() => deriveTriage([observation({ authorKind: 'other' })])).toThrow('INVALID_COMMENT_OBSERVATIONS')
    expect(() => deriveTriage([observation({ confidence: 2 })])).toThrow('INVALID_COMMENT_OBSERVATIONS')
    const result = deriveTriage([observation()])
    expect(Object.isFrozen(result)).toBe(true)
    expect(Object.isFrozen(result.evidenceRefs)).toBe(true)
  })
})
