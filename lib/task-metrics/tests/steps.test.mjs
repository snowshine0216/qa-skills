import { describe, it, expect } from 'vitest'
import { STEP_GROUPS, STEP_KEYS, STEP_OPTIONAL_KEYS, STEP_STATUSES } from '../schema.mjs'
import { validateTaskMetrics } from '../validate.mjs'
import { ownerExample, unavailableExample } from './fixtures.mjs'

const step = (over = {}) => ({ name: 'judge', group: 'subagent', llm_cost_usd: 0.31, tokens: 1000, ai_seconds: 100, wall_seconds: 130, machine_seconds: null, ...over })
const withSteps = (steps, base = ownerExample()) => ({ ...base, steps })
const good = () => [step(), step({ name: 'judge-repair', llm_cost_usd: 0.51, phase: 'Judge', status: 'ok' })]
const errorsOf = (record) => validateTaskMetrics(record)

describe('steps: the optional per-step breakdown (SPEC-contract-ext C1)', () => {
  it('names the step keys, groups and statuses', () => {
    expect(STEP_KEYS).toEqual(['name', 'group', 'llm_cost_usd', 'tokens', 'ai_seconds', 'wall_seconds', 'machine_seconds'])
    expect(STEP_OPTIONAL_KEYS).toEqual(['phase', 'status', 'model', 'effort'])
    expect(STEP_GROUPS).toEqual(['agent', 'lane', 'subagent', 'tla', 'pbt', 'gate', 'machine', 'unrecorded'])
    expect(STEP_STATUSES).toEqual(['ok', 'failed', 'skipped', 'open'])
  })

  it('accepts a record with steps whose costs sum to the record cost, and one without steps', () => {
    expect(errorsOf(withSteps(good()))).toEqual([])
    expect(errorsOf(ownerExample())).toEqual([])
  })

  it('rejects a non-array and an empty array', () => {
    expect(errorsOf(withSteps({}))).toContain('steps: must be an array')
    expect(errorsOf(withSteps([]))).toContain('steps: must hold at least one step')
  })

  it('rejects a missing key, an unknown key, a bad group, a bad status and an empty name or phase', () => {
    const { tokens: _t, ...noTokens } = step()
    expect(errorsOf(withSteps([noTokens, step({ llm_cost_usd: 0.51 })]))).toContain('steps[0].tokens: is required')
    expect(errorsOf(withSteps([step({ extra: 1 }), step({ llm_cost_usd: 0.51 })]))).toContain('steps[0].extra: unknown key')
    expect(errorsOf(withSteps([step({ group: 'other' }), step({ llm_cost_usd: 0.51 })]))).toContain(`steps[0].group: must be one of ${STEP_GROUPS.join(', ')}`)
    expect(errorsOf(withSteps([step({ status: 'done' }), step({ llm_cost_usd: 0.51 })]))).toContain(`steps[0].status: must be one of ${STEP_STATUSES.join(', ')}`)
    expect(errorsOf(withSteps([step({ name: '' }), step({ llm_cost_usd: 0.51 })]))).toContain('steps[0].name: must be a non-empty string')
    expect(errorsOf(withSteps([step({ phase: '' }), step({ llm_cost_usd: 0.51 })]))).toContain('steps[0].phase: must be a non-empty string')
  })

  it('takes numbers or null for tokens and time, and rejects a negative or a string', () => {
    expect(errorsOf(withSteps([step({ ai_seconds: null, machine_seconds: 40 }), step({ llm_cost_usd: 0.51 })]))).toEqual([])
    expect(errorsOf(withSteps([step({ wall_seconds: '130' }), step({ llm_cost_usd: 0.51 })]))).toContain('steps[0].wall_seconds: must be a finite number or null')
    expect(errorsOf(withSteps([step({ tokens: -1 }), step({ llm_cost_usd: 0.51 })]))).toContain('steps[0].tokens: must not be negative')
  })

  it('requires the step costs to sum to the record cost', () => {
    expect(errorsOf(withSteps([step(), step({ llm_cost_usd: 0.5 })]))).toContain('steps: llm_cost_usd must sum to the record llm_cost_usd (0.81)')
  })

  it('a priced record needs every step cost; an unavailable record has null step costs but may keep tokens', () => {
    expect(errorsOf(withSteps([step({ llm_cost_usd: null }), step({ llm_cost_usd: 0.82 })]))).toContain('steps[0].llm_cost_usd: may be null only when llm_cost_source is unavailable')
    const unpriced = [step({ llm_cost_usd: null, tokens: 1200 }), step({ llm_cost_usd: null, tokens: null })]
    expect(errorsOf(withSteps(unpriced, unavailableExample()))).toEqual([])
    expect(errorsOf(withSteps([step(), step({ llm_cost_usd: null })], unavailableExample()))).toContain('steps[0].llm_cost_usd: must be null when llm_cost_source is unavailable')
  })

  it('takes an optional model and effort: a non-empty string or null (auto-mode A6)', () => {
    expect(errorsOf(withSteps([step({ model: 'claude-opus-5-5', effort: 'high' }), step({ llm_cost_usd: 0.51, model: null, effort: null })]))).toEqual([])
    expect(errorsOf(withSteps([step({ model: '' }), step({ llm_cost_usd: 0.51, effort: 3 })]))).toEqual([
      'steps[0].model: must be a string or null', 'steps[1].effort: must be a string or null',
    ])
  })
})
