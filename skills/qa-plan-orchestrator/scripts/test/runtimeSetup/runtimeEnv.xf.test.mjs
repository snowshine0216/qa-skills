import { describe, it, expect } from 'vitest'
import { isXfAuditEnabled, isXfAuditDisabledByCli } from '../../lib/xfAudit/xfAuditEnv.mjs'

describe('isXfAuditEnabled — AC-ENV-1', () => {
  it('returns true for "true" (lowercase)', () => {
    expect(isXfAuditEnabled({ FQPO_XF_AUDIT_ENABLED: 'true' })).toBe(true)
  })
  it('returns true for "TRUE" (case-insensitive)', () => {
    expect(isXfAuditEnabled({ FQPO_XF_AUDIT_ENABLED: 'TRUE' })).toBe(true)
  })
  it('returns true for "1"', () => {
    expect(isXfAuditEnabled({ FQPO_XF_AUDIT_ENABLED: '1' })).toBe(true)
  })
  it('returns false for "false"', () => {
    expect(isXfAuditEnabled({ FQPO_XF_AUDIT_ENABLED: 'false' })).toBe(false)
  })
  it('returns false for "0"', () => {
    expect(isXfAuditEnabled({ FQPO_XF_AUDIT_ENABLED: '0' })).toBe(false)
  })
  it('returns false for "random"', () => {
    expect(isXfAuditEnabled({ FQPO_XF_AUDIT_ENABLED: 'random' })).toBe(false)
  })
  it('returns true when unset (default-on per spec § Default-On Audit)', () => {
    expect(isXfAuditEnabled({})).toBe(true)
  })
  it('returns false when empty string', () => {
    expect(isXfAuditEnabled({ FQPO_XF_AUDIT_ENABLED: '' })).toBe(false)
  })
})

describe('isXfAuditDisabledByCli — AC-ENV-2', () => {
  it('returns true for "true"', () => {
    expect(isXfAuditDisabledByCli({ FQPO_XF_AUDIT_DISABLED_BY_CLI: 'true' })).toBe(true)
  })
  it('returns true for "1"', () => {
    expect(isXfAuditDisabledByCli({ FQPO_XF_AUDIT_DISABLED_BY_CLI: '1' })).toBe(true)
  })
  it('returns false for any other value', () => {
    expect(isXfAuditDisabledByCli({ FQPO_XF_AUDIT_DISABLED_BY_CLI: 'false' })).toBe(false)
    expect(isXfAuditDisabledByCli({ FQPO_XF_AUDIT_DISABLED_BY_CLI: 'random' })).toBe(false)
    expect(isXfAuditDisabledByCli({})).toBe(false)
  })
})
