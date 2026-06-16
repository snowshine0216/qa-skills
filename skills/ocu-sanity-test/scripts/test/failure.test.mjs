import { describe, it, expect } from 'vitest'
import { buildFailureContext } from '../lib/failure.mjs'

describe('buildFailureContext', () => {
  it('captures a declarative step failure', () => {
    const ctx = buildFailureContext({
      part: 'part1', step: { id: 'p1-s10', action: 'click', target: { role: 'button', name: 'Create New' } },
      expected: 'element clickable', actual: 'element not found',
      screenshot: 'parts/part1/screenshots/p1-10.png', consoleErrors: ['TypeError x'],
    })
    expect(ctx).toEqual({
      part: 'part1', stepId: 'p1-s10', kind: 'action:click',
      target: { role: 'button', name: 'Create New' },
      expected: 'element clickable', actual: 'element not found',
      screenshot: 'parts/part1/screenshots/p1-10.png', consoleErrors: ['TypeError x'],
    })
  })

  it('labels handler steps and defaults consoleErrors to []', () => {
    const ctx = buildFailureContext({
      part: 'part1', step: { id: 'p1-s14', handler: 'importAirlineSampleData', args: { sample: 'Airline Sample Data' } },
      expected: 'dataset imported', actual: 'dialog never appeared', screenshot: 's.png',
    })
    expect(ctx.kind).toBe('handler:importAirlineSampleData')
    expect(ctx.target).toEqual({ sample: 'Airline Sample Data' })
    expect(ctx.consoleErrors).toEqual([])
  })
})
