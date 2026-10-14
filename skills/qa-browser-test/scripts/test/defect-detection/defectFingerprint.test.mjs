// skills/qa-browser-test/scripts/test/defectFingerprint.test.mjs
import { describe, it, expect } from 'vitest'
import { computeFingerprint, redactEvidence } from '../../lib/defect-detection/defectFingerprint.mjs'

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

describe('computeBehavioralFingerprint', () => {
  it('uses canonical field order for behavioral oracle and authoritative scope identity', async () => {
    const { computeBehavioralFingerprint } = await import('../../lib/defect-detection/defectFingerprint.mjs')
    const left = { expected_behavior: 'saved', observed_behavior: 'reset',
      oracle: { description: 'stays saved', source_ref: 'spec#save' } }
    const right = { observed_behavior: 'reset', expected_behavior: 'saved',
      oracle: { source_ref: 'spec#save', description: 'stays saved' } }
    const leftScope = { environment_build: '17', account: 'a', prerequisite_ids: ['p'] }
    const rightScope = { prerequisite_ids: ['p'], account: 'a', environment_build: '17' }
    expect(computeBehavioralFingerprint(left, leftScope))
      .toBe(computeBehavioralFingerprint(right, rightScope))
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

  it('redacts BOTH authToken= and pwd= in a realistic MSTR URL (Amendment B)', () => {
    const url = 'https://tec-l-1183620.labs.microstrategy.com/MicroStrategyLibrary/api/documents/ABC?authToken=secret123&pwd=hunter2'
    const out = redactEvidence(url)
    expect(out).not.toContain('secret123')
    expect(out).not.toContain('hunter2')
    expect(out).toContain('authToken=[REDACTED]')
  })

  it('redacts auth_token and bare token query params', () => {
    expect(redactEvidence('GET /api?auth_token=abc123 200')).not.toContain('abc123')
    expect(redactEvidence('GET /api?token=xyz789 200')).not.toContain('xyz789')
  })
})

import { redactEvidenceObject } from '../../lib/defect-detection/defectFingerprint.mjs'

describe('redactEvidenceObject', () => {
  it('redacts string fields inside the structured evidence object (nit #3)', () => {
    const evidence = {
      screenshots: ['scenarios/s1/screenshots/001.png'],
      console: ['authorization: Bearer abc.def.ghi'],
      network: ['GET https://tec-l-1183620.labs.microstrategy.com/api?authToken=secret123 500'],
    }
    const out = redactEvidenceObject(evidence)
    expect(out.console[0]).not.toContain('abc.def.ghi')
    expect(out.network[0]).not.toContain('secret123')
    expect(out.network[0]).toContain('[REDACTED_HOST]')
    // screenshots are paths, not secrets — left intact but still mapped (no crash on non-secret strings)
    expect(out.screenshots[0]).toBe('scenarios/s1/screenshots/001.png')
  })

  it('returns a NEW object (does not mutate the input)', () => {
    const evidence = { console: ['pwd=hunter2'], network: [], screenshots: [] }
    const out = redactEvidenceObject(evidence)
    expect(out).not.toBe(evidence)
    expect(evidence.console[0]).toBe('pwd=hunter2') // original untouched
    expect(out.console[0]).not.toContain('hunter2')
  })

  it('passes through non-object / nullish input unchanged', () => {
    expect(redactEvidenceObject(null)).toBe(null)
    expect(redactEvidenceObject('a string')).toBe('a string')
  })

  it('redacts string values nested inside non-array object fields too', () => {
    const out = redactEvidenceObject({ note: 'token=xyz789', meta: { url: 'pwd=p' } })
    expect(out.note).not.toContain('xyz789')
    expect(out.meta.url).not.toContain('=p')
  })
})
