import { describe, expect, it } from 'vitest'
import { CSP, DEFAULT_BIND, MAX_BODY_BYTES } from '../../lib/http/constants.mjs'
import { STATIC_ROOT } from '../../lib/http/static.mjs'

const CDT_CSP = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'"

describe('HTTP constants', () => {
  it('defaults to an unauthenticated 0.0.0.0:4320 bind', () => {
    expect(DEFAULT_BIND).toEqual({ host: '0.0.0.0', port: 4320 })
    expect(DEFAULT_BIND.port).toBe(4320)
    expect(DEFAULT_BIND.host).toBe('0.0.0.0')
  })

  it('copies the CDT CSP byte-for-byte with style-src self and no unsafe-inline', () => {
    expect(CSP).toBe(CDT_CSP)
    expect(CSP).toContain("style-src 'self'")
    expect(CSP).not.toContain('unsafe-inline')
  })

  it('caps overlay accept bodies at 16 KiB', () => {
    expect(MAX_BODY_BYTES).toBe(16384)
  })

  it('resolves STATIC_ROOT to skills/customer-defect-trends/static, not prototypes', () => {
    const root = STATIC_ROOT.replace(/\\/g, '/').replace(/\/+$/, '')
    expect(root.endsWith('skills/customer-defect-trends/static')).toBe(true)
    expect(STATIC_ROOT).not.toContain('.scratch')
    expect(STATIC_ROOT).not.toContain('prototypes')
  })
})
