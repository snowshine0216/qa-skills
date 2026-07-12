import { describe, it, expect } from 'vitest'
import { validateRefineDispositionsShape } from '../lib/refine.mjs'

// Binding handoff item 1 (Task 5.5): refine_dispositions.json JSON-schema validation —
// shape + vocabulary (add|merge-into|supersede|no-change) + category/subcategory
// presence on add rows. Runs BEFORE applyRefine ever sees the file, so a malformed
// diff-agent output fails loudly here with the baseline never touched.
describe('validateRefineDispositionsShape', () => {
  it('accepts a well-formed dispositions payload covering all four verbs', () => {
    const json = {
      dispositions: [
        { scenario_title: 'A <P1>', disposition: 'no-change', reason: 'evidence does not touch it' },
        { scenario_title: 'B <P1>', disposition: 'merge-into', target_title: 'A <P1>', reason: 'late figma shows same flow' },
        { scenario_title: 'C <P1>', disposition: 'supersede', target_title: 'A <P1>', reason: 'differently scoped now' },
        { scenario_title: 'D <P2>', disposition: 'add', reason: 'new evidence', category: 'Cat', subcategory: 'Sub' },
      ],
    }
    expect(validateRefineDispositionsShape(json)).toEqual({ ok: true, errors: [] })
  })

  it('rejects a payload missing the dispositions array', () => {
    const r = validateRefineDispositionsShape({})
    expect(r.ok).toBe(false)
    expect(r.errors[0]).toMatch(/dispositions.*array/)
  })

  it('rejects an unknown disposition value', () => {
    const r = validateRefineDispositionsShape({ dispositions: [{ scenario_title: 'A', disposition: 'delete', reason: 'x' }] })
    expect(r.ok).toBe(false)
    expect(r.errors[0]).toMatch(/disposition "delete"/)
  })

  it('rejects a merge-into/supersede row missing target_title', () => {
    const r = validateRefineDispositionsShape({ dispositions: [{ scenario_title: 'A', disposition: 'merge-into', reason: 'x' }] })
    expect(r.ok).toBe(false)
    expect(r.errors[0]).toMatch(/target_title is required/)
  })

  it('rejects an add row missing category or subcategory', () => {
    const r = validateRefineDispositionsShape({ dispositions: [{ scenario_title: 'A', disposition: 'add', reason: 'x' }] })
    expect(r.ok).toBe(false)
    expect(r.errors).toEqual(expect.arrayContaining([
      expect.stringMatching(/category is required/),
      expect.stringMatching(/subcategory is required/),
    ]))
  })

  it('rejects a row missing scenario_title or reason', () => {
    const r = validateRefineDispositionsShape({ dispositions: [{ disposition: 'no-change' }] })
    expect(r.ok).toBe(false)
    expect(r.errors).toEqual(expect.arrayContaining([
      expect.stringMatching(/scenario_title is required/),
      expect.stringMatching(/reason is required/),
    ]))
  })

  it('collects errors for every offending row, not just the first', () => {
    const r = validateRefineDispositionsShape({
      dispositions: [
        { scenario_title: '', disposition: 'no-change', reason: '' },
        { scenario_title: 'A', disposition: 'bogus', reason: 'x' },
      ],
    })
    expect(r.errors.length).toBeGreaterThanOrEqual(3)
  })
})
