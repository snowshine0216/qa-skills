import { describe, it, expect } from 'vitest'
import { defaultTask } from '../lib/run-context/workflowState.mjs'

describe('defaultTask — inputs.objects_to_create_seed', () => {
  it('defaults inputs to an empty object', () => {
    const t = defaultTask('X-1', '/plan.md', {})
    expect(t.inputs).toEqual({})
  })

  it('preserves an objects_to_create_seed passed in flags', () => {
    const t = defaultTask('X-1', '/plan.md', {}, { objects_to_create_seed: 'objects_to_create.seed.json' })
    expect(t.inputs.objects_to_create_seed).toBe('objects_to_create.seed.json')
  })

  it('keeps the existing flags fields intact when inputs is set', () => {
    const t = defaultTask('X-1', '/plan.md', {}, { headless: false, objects_to_create_seed: 'x.json' })
    expect(t.flags.headless).toBe(false)
    expect(t.inputs.objects_to_create_seed).toBe('x.json')
  })
})
