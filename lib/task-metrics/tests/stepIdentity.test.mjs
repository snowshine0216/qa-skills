import { describe, expect, it } from 'vitest'
import { withStepIdentity } from '../stepIdentity.mjs'

const step = (over) => ({ name: 'validate', group: 'agent', llm_cost_usd: 0.4, tokens: 10, ai_seconds: 1, wall_seconds: 2, machine_seconds: null, ...over })

describe('withStepIdentity', () => {
  it('fills a step with a cost or tokens but no model or effort from the session identity', () => {
    expect(withStepIdentity([step({})], { model: 'gpt-6.2-sol', effort: 'high' })).toEqual([step({ model: 'gpt-6.2-sol', effort: 'high' })])
    expect(withStepIdentity([step({ model: null, effort: null, group: 'unrecorded', name: '(between steps)' })], { model: 'claude-opus-5-5', effort: 'medium' })[0])
      .toMatchObject({ model: 'claude-opus-5-5', effort: 'medium' })
  })

  it('keeps a model or effort the step already names', () => {
    expect(withStepIdentity([step({ model: 'claude-sonnet-5-5', effort: 'low' })], { model: 'claude-opus-5-5', effort: 'high' })[0])
      .toMatchObject({ model: 'claude-sonnet-5-5', effort: 'low' })
  })

  it('leaves a step that spent nothing (a human gate, a script step) without an LLM identity', () => {
    const gate = step({ name: 'owner-review', group: 'human', llm_cost_usd: 0, tokens: 0 })
    expect(withStepIdentity([gate], { model: 'claude-opus-5-5', effort: 'high' })).toEqual([gate])
  })

  it('adds nothing when the identity is unknown, and never mutates its input', () => {
    const steps = Object.freeze([Object.freeze(step({}))])
    expect(withStepIdentity(steps, { model: null, effort: null })).toEqual([step({})])
    expect(withStepIdentity(steps, { model: 'none', effort: null })).toEqual([step({})])
    expect(withStepIdentity(null, { model: 'm', effort: 'high' })).toBeNull()
  })
})
