// Renamed from refine.apply.test.mjs (batch-7, step 7: scenario
// transformation / apply) — the applyRefine half of that file moved to
// scripts/test/refine/applyRefine.test.mjs, mirroring applyRefine's new
// physical home at lib/refine/applyRefine.mjs. clearMatchingProvisional
// itself has NOT moved yet (it stays in lib/refine.mjs until batch-7 step 8,
// the commit/archive transaction), so this file stays at the top level,
// mirroring refine.mjs's own current location.
import { describe, it, expect } from 'vitest'
import { clearMatchingProvisional } from '../lib/refine.mjs'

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
