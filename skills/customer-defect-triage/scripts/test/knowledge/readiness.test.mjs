import { describe, expect, it } from 'vitest'
import { evaluateKnowledgeReadiness } from '../../lib/knowledge/readiness.mjs'
import { buildClosedDefectRecord } from '../../lib/knowledge/record.mjs'
import { INPUT, emptyBuiltInput, humanRootCause } from './readinessFixtures.mjs'

describe('knowledge readiness reducer', () => {
  it('is a pure function of the structured record', () => {
    const record = humanRootCause()
    const first = evaluateKnowledgeReadiness(record)
    const second = evaluateKnowledgeReadiness(record)
    expect(first).toEqual({ status: 'ready', reasons: [] })
    expect(second).toEqual(first)
    expect(Object.isFrozen(first)).toBe(true)
    expect(record.knowledgeReadiness).toEqual({
      status: 'incomplete',
      reasons: ['missing-reusable-lesson'],
    })
  })

  it('attaches evaluated readiness on build instead of a constant ready stamp', () => {
    expect(buildClosedDefectRecord(INPUT).knowledgeReadiness).toEqual({
      status: 'ready',
      reasons: [],
    })
    expect(buildClosedDefectRecord(emptyBuiltInput()).knowledgeReadiness).toEqual({
      status: 'incomplete',
      reasons: ['missing-reusable-lesson'],
    })
  })
})
