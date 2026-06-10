// skills/qa-browser-test/scripts/test/defectFingerprint.test.mjs
import { describe, it, expect } from 'vitest'
import { computeFingerprint, redactEvidence } from '../lib/defectFingerprint.mjs'

describe('computeFingerprint', () => {
  const signal = { channel: 'network', level: 'error', url: 'https://h/api', status: 500, message: 'boom', ts: 1 }

  it('is deterministic for identical inputs', () => {
    const a = computeFingerprint({ source: 'network', signal, operation: 'Copy To' })
    const b = computeFingerprint({ source: 'network', signal, operation: 'Copy To' })
    expect(a).toBe(b)
  })

  it('ignores signal timestamp (ts) so re-observation does not change identity', () => {
    const a = computeFingerprint({ source: 'network', signal: { ...signal, ts: 1 }, operation: 'Copy To' })
    const b = computeFingerprint({ source: 'network', signal: { ...signal, ts: 999 }, operation: 'Copy To' })
    expect(a).toBe(b)
  })

  it('differs when operation differs', () => {
    const a = computeFingerprint({ source: 'network', signal, operation: 'Copy To' })
    const b = computeFingerprint({ source: 'network', signal, operation: 'Move To' })
    expect(a).not.toBe(b)
  })

  it('incorporates invId when present', () => {
    const a = computeFingerprint({ source: 'invariant', signal, operation: 'Copy To' })
    const b = computeFingerprint({ source: 'invariant', signal, operation: 'Copy To', invId: 'INV-7' })
    expect(a).not.toBe(b)
  })
})

describe('redactEvidence', () => {
  it('redacts password query params', () => {
    expect(redactEvidence('GET /login?user=a&password=secret123 200')).not.toContain('secret123')
  })

  it('redacts internal lab hostnames', () => {
    const out = redactEvidence('failed https://tec-l-1183620.labs.microstrategy.com/api 500')
    expect(out).not.toContain('tec-l-1183620.labs.microstrategy.com')
    expect(out).toContain('[REDACTED_HOST]')
  })

  it('redacts bearer/session tokens', () => {
    expect(redactEvidence('authorization: Bearer abc.def.ghi')).not.toContain('abc.def.ghi')
  })

  it('leaves benign text unchanged', () => {
    expect(redactEvidence('AG.getFilterType is not a function')).toBe('AG.getFilterType is not a function')
  })

  it('redacts Basic auth credentials', () => {
    const out = redactEvidence('Authorization: Basic dXNlcjpwYXNzd29yZA==')
    expect(out).not.toContain('dXNlcjpwYXNzd29yZA==')
    expect(out).toContain('[REDACTED]')
  })
})
