// skills/qa-browser-test/scripts/test/productDefect.test.mjs
import { describe, it, expect } from 'vitest'
import { validateProductDefect, SEVERITIES, TRIAGE_STATES } from '../../lib/defect-detection/productDefect.mjs'

const base = {
  detected_at: '2026-06-10T00:00:00.000Z',
  scenario_id: 'scenario-001',
  severity: 'high',
  title: 'JS error on copy with filter',
  fingerprint: 'abc123',
  source: 'console',
  observed: 'AG.getFilterType is not a function',
  expected: 'no console error',
  evidence: { screenshots: [], console: ['AG.getFilterType is not a function'], network: [] },
}

describe('validateProductDefect', () => {
  it('accepts a complete record and defaults triage_state to new', () => {
    const out = validateProductDefect(base)
    expect(out.triage_state).toBe('new')
    expect(out.scenario_id).toBe('scenario-001')
  })

  it('throws on a missing required field', () => {
    const { title, ...noTitle } = base
    expect(() => validateProductDefect(noTitle)).toThrow(/title/)
  })

  it('throws on an invalid severity', () => {
    expect(() => validateProductDefect({ ...base, severity: 'urgent' })).toThrow(/severity/)
  })

  it('throws on an empty fingerprint', () => {
    expect(() => validateProductDefect({ ...base, fingerprint: '' })).toThrow(/fingerprint/)
  })

  it('rejects an invalid explicit triage_state', () => {
    expect(() => validateProductDefect({ ...base, triage_state: 'maybe' })).toThrow(/triage_state/)
  })

  it('exposes the enums', () => {
    expect(SEVERITIES).toContain('high')
    expect(TRIAGE_STATES).toContain('new')
  })
})

// ─────────────────────────────────────────────────────────────
// B6 — optional-field type guards
// ─────────────────────────────────────────────────────────────
describe('validateProductDefect — optional fields (002)', () => {
  it('accepts a defect with valid optional fields', () => {
    const out = validateProductDefect({
      ...base,
      inv_id: 'abc-123',
      lane: 'lane-1',
      generation: 1,
      confidence: 0.9,
      intermittent: false,
      redaction_applied: true,
    })
    expect(out.inv_id).toBe('abc-123')
    expect(out.lane).toBe('lane-1')
    expect(out.generation).toBe(1)
    expect(out.confidence).toBe(0.9)
    expect(out.intermittent).toBe(false)
    expect(out.redaction_applied).toBe(true)
  })

  it('accepts intermittent as an object', () => {
    const out = validateProductDefect({ ...base, intermittent: { retry_count: 2 } })
    expect(out.intermittent).toEqual({ retry_count: 2 })
  })

  it('accepts absent optionals (back-compat)', () => {
    expect(() => validateProductDefect(base)).not.toThrow()
  })

  it('throws on inv_id that is not a string', () => {
    expect(() => validateProductDefect({ ...base, inv_id: 42 })).toThrow(/inv_id/)
  })

  it('throws on lane that is not a string', () => {
    expect(() => validateProductDefect({ ...base, lane: 99 })).toThrow(/lane/)
  })

  it('throws on generation that is not an integer', () => {
    expect(() => validateProductDefect({ ...base, generation: 'two' })).toThrow(/generation/)
  })

  it('throws on generation that is a float', () => {
    expect(() => validateProductDefect({ ...base, generation: 1.5 })).toThrow(/generation/)
  })

  it('throws on confidence that is not a number', () => {
    expect(() => validateProductDefect({ ...base, confidence: 'high' })).toThrow(/confidence/)
  })

  it('throws on confidence that is outside [0,1]', () => {
    expect(() => validateProductDefect({ ...base, confidence: 2 })).toThrow(/confidence/)
    expect(() => validateProductDefect({ ...base, confidence: -0.1 })).toThrow(/confidence/)
  })

  it('throws on intermittent that is a string (not bool or object)', () => {
    expect(() => validateProductDefect({ ...base, intermittent: 'yes' })).toThrow(/intermittent/)
  })

  it('throws on redaction_applied that is not a boolean', () => {
    expect(() => validateProductDefect({ ...base, redaction_applied: 'yes' })).toThrow(/redaction_applied/)
  })

  // 002-review finding 3: typeof null === 'object' so the object-branch accepted null.
  it('throws on intermittent: null (null is not a valid bool or plain object)', () => {
    expect(() => validateProductDefect({ ...base, intermittent: null })).toThrow(/intermittent/)
  })

  it('still accepts intermittent: true after null guard', () => {
    expect(() => validateProductDefect({ ...base, intermittent: true })).not.toThrow()
  })

  it('still accepts intermittent as a plain object after null guard', () => {
    expect(() => validateProductDefect({ ...base, intermittent: { reproductions: 2 } })).not.toThrow()
  })
})
