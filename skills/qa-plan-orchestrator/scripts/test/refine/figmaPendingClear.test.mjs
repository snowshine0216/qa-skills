// Moved out of ../refine.clearMatchingProvisional.test.mjs (batch-7, step 8:
// commit/archive transaction) — physical home is now
// lib/refine/figmaPendingClear.mjs. Adds new coverage for
// deriveFigmaPendingClear, the pure ADR-0016/G4 decision previously inlined
// in runRefine's commit phase with no direct unit test (only indirect
// exercise via the subprocess "UX gate smoke (c)/(e)" tests in
// refine.runSmoke.test.mjs, unchanged by this move).
import { describe, it, expect } from 'vitest'
import { clearMatchingProvisional, deriveFigmaPendingClear } from '../../lib/refine/figmaPendingClear.mjs'

describe('clearMatchingProvisional', () => {
  it('drops figma-pending immutably and keeps others', () => {
    const t0 = { provisional: [{ kind: 'figma-pending' }, { kind: 'other' }] }
    const t1 = clearMatchingProvisional(t0, ['figma-pending'])
    expect(t1.provisional).toEqual([{ kind: 'other' }])
    expect(t0.provisional).toHaveLength(2) // no mutation
  })

  // Additive: uxPreflight.stampProvisional only ever adds to task.provisional, but a
  // caller composing a fresh task object may omit the field entirely — must not throw.
  it('defaults to an empty provisional array when the task has none', () => {
    const t1 = clearMatchingProvisional({}, ['figma-pending'])
    expect(t1.provisional).toEqual([])
  })

  // Additive: an empty kinds list clears nothing.
  it('keeps everything when kinds is empty', () => {
    const t0 = { provisional: [{ kind: 'figma-pending' }] }
    expect(clearMatchingProvisional(t0, []).provisional).toEqual([{ kind: 'figma-pending' }])
  })
})

describe('deriveFigmaPendingClear', () => {
  it('marker present + captureArrived: clears the marker, taskWithMarker is the ORIGINAL (unchanged) task', () => {
    const task = { provisional: [{ kind: 'figma-pending' }] }
    const result = deriveFigmaPendingClear(task, true)
    expect(result.willClearFigmaPending).toBe(true)
    expect(result.taskWithMarker).toBe(task) // same reference, never mutated
    expect(result.taskAfterClear.provisional).toEqual([])
  })

  it('marker present + captureArrived false: does NOT clear — G4 (no unconditional clear)', () => {
    const task = { provisional: [{ kind: 'figma-pending' }] }
    const result = deriveFigmaPendingClear(task, false)
    expect(result.willClearFigmaPending).toBe(false)
    expect(result.taskAfterClear).toBe(task)
    expect(result.taskAfterClear.provisional).toEqual([{ kind: 'figma-pending' }])
  })

  it('no marker present: never clears, regardless of captureArrived', () => {
    const task = { provisional: [] }
    expect(deriveFigmaPendingClear(task, true).willClearFigmaPending).toBe(false)
    expect(deriveFigmaPendingClear(task, false).willClearFigmaPending).toBe(false)
  })
})
