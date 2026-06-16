import { describe, it, expect } from 'vitest'
import { validateManifest, resolveStep } from '../lib/manifest.mjs'
import { createRunState } from '../lib/state.mjs'

const handlers = new Set(['importAirlineSampleData'])

describe('validateManifest', () => {
  it('accepts a valid manifest', () => {
    const m = { steps: [
      { id: 'a', action: 'click', target: { text: 'Create New' } },
      { id: 'b', handler: 'importAirlineSampleData', args: {} },
    ] }
    expect(validateManifest(m, handlers)).toBe(m)
  })

  it('rejects a missing/duplicate id', () => {
    expect(() => validateManifest({ steps: [{ action: 'click' }] }, handlers)).toThrow(/missing id/)
    expect(() => validateManifest({ steps: [{ id: 'x', action: 'wait' }, { id: 'x', action: 'wait' }] }, handlers)).toThrow(/duplicate/)
  })

  it('rejects an unknown action', () => {
    expect(() => validateManifest({ steps: [{ id: 'x', action: 'teleport' }] }, handlers)).toThrow(/unknown action/)
  })

  it('rejects an unknown handler', () => {
    expect(() => validateManifest({ steps: [{ id: 'x', handler: 'nope' }] }, handlers)).toThrow(/unknown handler/)
  })
})

describe('resolveStep', () => {
  const state = createRunState(new Date(2026, 5, 3, 14, 30))
  it('resolves $vars in value, target, and args', () => {
    const step = { id: 's', action: 'fill', value: '$D01', target: { label: '$R01' }, args: { name: '$BM02' } }
    const r = resolveStep(step, state)
    expect(r.value).toBe('D01_Lizhu_0603_1430')
    expect(r.target.label).toBe('R01_Lizhu_0603_1430')
    expect(r.args.name).toBe('BM02_0603_1430')
  })
})
