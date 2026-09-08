import { describe, expect, it } from 'vitest'
import { sanitizeDeliveryView } from '../../lib/delivery/sanitize.mjs'

describe('sanitizeDeliveryView', () => {
  it('INT-04 names, credentials, and incident IDs are stripped from delivery sidecars', () => {
    const blob = [
      'password: secret',
      'INC99999 opened for Acme Fixture Co',
      'customer Acme Fixture Co cannot export',
    ].join('\n')
    const view = sanitizeDeliveryView(blob, { names: ['Acme Fixture Co'] })

    expect(view.text).toContain('password: [REDACTED]')
    expect(view.text).not.toMatch(/secret/)
    expect(view.text).not.toMatch(/INC99999/)
    expect(view.text).not.toMatch(/Acme Fixture Co/)
    expect(view.text).not.toMatch(/\bINC\d+\b/i)
    expect(view.text).not.toMatch(/\bSN\d+\b/i)
  })
})
