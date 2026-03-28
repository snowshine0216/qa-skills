import { describe, it, expect } from 'vitest'
import { buildOutputPath } from './output.mjs'

describe('buildOutputPath', () => {
  it('produces correct path structure', () => {
    const result = buildOutputPath('/home/user/.qa-skills', 'rca', new Date('2026-03-28'))
    expect(result).toBe('/home/user/.qa-skills/output/rca/2026-03-28')
  })

  it('zero-pads month and day', () => {
    const result = buildOutputPath('/base', 'rca', new Date('2026-01-05'))
    expect(result).toBe('/base/output/rca/2026-01-05')
  })

  it('uses today when no date provided', () => {
    const result = buildOutputPath('/base', 'rca')
    expect(result).toMatch(/^\/base\/output\/rca\/\d{4}-\d{2}-\d{2}$/)
  })

  it('is deterministic — same inputs produce same output', () => {
    const date = new Date('2026-03-28')
    const a = buildOutputPath('/base', 'defects-analysis', date)
    const b = buildOutputPath('/base', 'defects-analysis', date)
    expect(a).toBe(b)
  })
})
