import { describe, expect, it } from 'vitest'
import { sanitizeEvidenceText, sanitizeLookup } from '../../lib/evidence/sanitize.mjs'

describe('INT-04 evidence sanitization', () => {
  it('INT-04 strips credentials, customer names, and INC from persisted evidence text', () => {
    const raw = [
      '# QA Plan',
      'password: secret',
      'Authorization: Bearer abc',
      'Acme Fixture Co reported INC12345',
    ].join('\n')
    const sanitized = sanitizeEvidenceText(raw, ['Acme Fixture Co'])
    expect(sanitized).not.toContain('secret')
    expect(sanitized).not.toContain('Bearer abc')
    expect(sanitized).not.toContain('Acme Fixture Co')
    expect(sanitized).not.toMatch(/INC12345/i)
    expect(sanitized).toContain('password: [REDACTED]')
    expect(sanitized).toContain('Authorization: [REDACTED]')
  })

  it('INT-04 sanitizes lookup payloads without storing unsanitized bodies', () => {
    const lookup = sanitizeLookup({
      schemaVersion: 'customer-defect-trends-evidence-lookup/v1',
      sources: [{
        text: 'password: secret\nAuthorization: Bearer abc\nAcme Fixture Co INC12345',
      }],
      unknown: { reason: 'see INC12345', nextAction: 'ask Acme Fixture Co' },
    }, ['Acme Fixture Co'])
    const payload = JSON.stringify(lookup)
    expect(payload).not.toContain('secret')
    expect(payload).not.toContain('Bearer abc')
    expect(payload).not.toContain('Acme Fixture Co')
    expect(payload).not.toMatch(/INC12345/i)
  })
})
