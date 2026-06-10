// skills/qa-browser-test/scripts/test/productDefect.test.mjs
import { describe, it, expect } from 'vitest'
import { validateProductDefect, SEVERITIES, TRIAGE_STATES } from '../lib/productDefect.mjs'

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
