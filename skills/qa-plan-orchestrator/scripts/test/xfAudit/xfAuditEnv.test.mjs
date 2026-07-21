import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { isReservoirOptional, isXfAuditEnabled, isXfAuditDisabledByCli } from '../../lib/xfAudit/xfAuditEnv.mjs'

describe('xfAuditEnv — isReservoirOptional (AC-ENV-3, AC-T-6, AC-T-6a)', () => {
  let savedEnv
  beforeEach(() => { savedEnv = { ...process.env } })
  afterEach(() => { process.env = savedEnv })

  it('returns false when env is undefined', () => {
    expect(isReservoirOptional({})).toBe(false)
  })

  it('returns false for empty string', () => {
    expect(isReservoirOptional({ FQPO_XF_RESERVOIR_OPTIONAL: '' })).toBe(false)
  })

  it("returns true for '1'", () => {
    expect(isReservoirOptional({ FQPO_XF_RESERVOIR_OPTIONAL: '1' })).toBe(true)
  })

  it("returns true for 'TRUE' (case-insensitive)", () => {
    expect(isReservoirOptional({ FQPO_XF_RESERVOIR_OPTIONAL: 'TRUE' })).toBe(true)
  })

  it("returns false for 'yes' (degenerate synonym, AC-T-6a)", () => {
    expect(isReservoirOptional({ FQPO_XF_RESERVOIR_OPTIONAL: 'yes' })).toBe(false)
  })

  it("returns false for 'on' (degenerate synonym, AC-T-6a)", () => {
    expect(isReservoirOptional({ FQPO_XF_RESERVOIR_OPTIONAL: 'on' })).toBe(false)
  })

  it("returns false for '0' (degenerate synonym, AC-T-6a)", () => {
    expect(isReservoirOptional({ FQPO_XF_RESERVOIR_OPTIONAL: '0' })).toBe(false)
  })

  it("returns false for 'false' (degenerate synonym, AC-T-6a)", () => {
    expect(isReservoirOptional({ FQPO_XF_RESERVOIR_OPTIONAL: 'false' })).toBe(false)
  })

  it("returns true for ' 1 ' (surrounding spaces trimmed)", () => {
    expect(isReservoirOptional({ FQPO_XF_RESERVOIR_OPTIONAL: ' 1 ' })).toBe(true)
  })

  it("returns true for '1\\n' (trailing newline trimmed)", () => {
    expect(isReservoirOptional({ FQPO_XF_RESERVOIR_OPTIONAL: '1\n' })).toBe(true)
  })
})

describe('xfAuditEnv — existing helpers (sanity)', () => {
  it('isXfAuditEnabled returns true for "true"', () => {
    expect(isXfAuditEnabled({ FQPO_XF_AUDIT_ENABLED: 'true' })).toBe(true)
  })

  it('isXfAuditDisabledByCli returns false when unset', () => {
    expect(isXfAuditDisabledByCli({})).toBe(false)
  })
})

describe('isXfAuditEnabled — default-on semantics (spec red tests #1, #2)', () => {
  it('returns true when FQPO_XF_AUDIT_ENABLED is unset (red #1)', () => {
    expect(isXfAuditEnabled({})).toBe(true)
  })
  it('returns true for "true"/"1"/"TRUE" (case-insensitive)', () => {
    expect(isXfAuditEnabled({ FQPO_XF_AUDIT_ENABLED: 'true' })).toBe(true)
    expect(isXfAuditEnabled({ FQPO_XF_AUDIT_ENABLED: '1' })).toBe(true)
    expect(isXfAuditEnabled({ FQPO_XF_AUDIT_ENABLED: 'TRUE' })).toBe(true)
  })
  it('returns false for "false"/"0" (red #2)', () => {
    expect(isXfAuditEnabled({ FQPO_XF_AUDIT_ENABLED: 'false' })).toBe(false)
    expect(isXfAuditEnabled({ FQPO_XF_AUDIT_ENABLED: '0' })).toBe(false)
  })
  it('returns false for any other explicit value (conservative)', () => {
    expect(isXfAuditEnabled({ FQPO_XF_AUDIT_ENABLED: 'yes' })).toBe(false)
    expect(isXfAuditEnabled({ FQPO_XF_AUDIT_ENABLED: 'on' })).toBe(false)
    expect(isXfAuditEnabled({ FQPO_XF_AUDIT_ENABLED: 'maybe' })).toBe(false)
  })
})
