import { describe, it, expect } from 'vitest'
import { ATTEMPT_KEYS, COST_SOURCES, EVALUATION_KEYS, OPTIONAL_KEYS, REQUIRED_KEYS, SCHEMA, TOP_LEVEL_KEYS } from '../schema.mjs'
import { ownerExample } from './fixtures.mjs'

describe('qa-task-metrics/v1 schema constants', () => {
  it('names the schema id', () => {
    expect(SCHEMA).toBe('qa-task-metrics/v1')
  })

  it('allows exactly the owner example keys at the top level, plus the optional steps', () => {
    expect([...TOP_LEVEL_KEYS].sort()).toEqual([...Object.keys(ownerExample()), 'steps'].sort())
    expect(OPTIONAL_KEYS).toEqual(['context', 'steps'])
    expect([...REQUIRED_KEYS, ...OPTIONAL_KEYS].sort()).toEqual([...TOP_LEVEL_KEYS].sort())
  })

  it('lists the attempt and evaluation keys and the cost sources', () => {
    expect([...ATTEMPT_KEYS].sort()).toEqual(Object.keys(ownerExample().attempts[0]).sort())
    expect([...EVALUATION_KEYS].sort()).toEqual(['evidence_sufficient', 'failure_category', 'outcome_correct'])
    expect(COST_SOURCES).toEqual(['transcript', 'reported', 'backfill', 'unavailable'])
  })

  it('freezes every list', () => {
    expect(Object.isFrozen(TOP_LEVEL_KEYS) && Object.isFrozen(ATTEMPT_KEYS) && Object.isFrozen(COST_SOURCES)).toBe(true)
  })
})
