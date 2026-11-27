import { describe, it, expect } from 'vitest'
import { ATTEMPT_OPTIONAL_KEYS, COST_SOURCES, VERDICTLESS_TASK_TYPES } from '../schema.mjs'
import { costSourceOf } from '../costSource.mjs'
import { costSourceOf as fromIndex } from '../index.mjs'
import { validateTaskMetrics } from '../validate.mjs'
import { ownerExample, unavailableExample } from './fixtures.mjs'

const withAttemptSources = (record, sources) => ({ ...record, attempts: record.attempts.map((a, i) => ({ ...a, cost_source: sources[i] })) })

describe('cost sources (SPEC-contract-ext C1)', () => {
  it('adds backfill and lets an attempt say where its own cost came from', () => {
    expect(COST_SOURCES).toEqual(['transcript', 'reported', 'backfill', 'unavailable'])
    expect(ATTEMPT_OPTIONAL_KEYS).toEqual(['cost_source', 'thinking_effort'])
    expect(fromIndex).toBe(costSourceOf)
  })

  it('a backfill record names the ledger row it came from', () => {
    const backfill = { ...ownerExample(), llm_cost_source: 'backfill' }
    expect(validateTaskMetrics(backfill)).toContain('context.backfill_from: is required when llm_cost_source is backfill')
    expect(validateTaskMetrics({ ...backfill, context: { ...backfill.context, backfill_from: 'session-usage:claude:abc' } })).toEqual([])
    const { context: _c, ...noContext } = backfill
    expect(validateTaskMetrics(noContext)).toContain('context.backfill_from: is required when llm_cost_source is backfill')
  })

  it('rejects an unknown attempt cost_source', () => {
    expect(validateTaskMetrics(withAttemptSources(ownerExample(), ['transcript', 'guess']))).toContain(`attempts[1].cost_source: must be one of ${COST_SOURCES.join(', ')}`)
  })
})

describe('costSourceOf: the record source from its attempts', () => {
  const a = (cost_source, llm_cost_usd = 1) => ({ cost_source, llm_cost_usd })
  it('unavailable beats reported beats backfill beats transcript; an unpriced attempt is unavailable', () => {
    expect(costSourceOf([a('transcript'), a('transcript')])).toBe('transcript')
    expect(costSourceOf([a('transcript'), a('backfill')])).toBe('backfill')
    expect(costSourceOf([a('backfill'), a('reported')])).toBe('reported')
    expect(costSourceOf([a('reported'), a('unavailable', null)])).toBe('unavailable')
    expect(costSourceOf([a('transcript', null)])).toBe('unavailable')
    expect(costSourceOf([{ llm_cost_usd: 1 }])).toBe('transcript')
  })

  it('the validator holds the record to it when every attempt names its source', () => {
    expect(validateTaskMetrics(withAttemptSources(ownerExample(), ['transcript', 'reported']))).toContain('llm_cost_source: must be reported for these attempts')
    expect(validateTaskMetrics({ ...withAttemptSources(ownerExample(), ['transcript', 'reported']), llm_cost_source: 'reported' })).toEqual([])
    expect(validateTaskMetrics(withAttemptSources(unavailableExample(), ['unavailable', 'unavailable']))).toEqual([])
  })
})

describe('shared_session: one backfilled session that paid several runs', () => {
  const shared = (context) => ({ ...ownerExample(), task_type: 'shared_session', agent_verdict: null, llm_cost_source: 'backfill', context })
  it('is verdictless and lists its runs', () => {
    expect(VERDICTLESS_TASK_TYPES).toContain('shared_session')
    expect(validateTaskMetrics(shared({ backfill_from: 'session-usage:claude:abc', shared_runs: 'BCVE-1/r1;BCVE-2/r2', shared_run_count: 2 }))).toEqual([])
  })
  it('requires shared_runs and a shared_run_count of at least 2', () => {
    const errors = validateTaskMetrics(shared({ backfill_from: 'x', shared_run_count: 1 }))
    expect(errors).toContain('context.shared_runs: is required for a shared_session')
    expect(errors).toContain('context.shared_run_count: must be an integer of at least 2 for a shared_session')
  })
})
