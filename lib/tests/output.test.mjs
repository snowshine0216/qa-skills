import { describe, it, expect } from 'vitest'
import { buildOutputPath, buildSkillRunPath } from '../output.mjs'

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

describe('buildSkillRunPath', () => {
  it('produces correct path structure', () => {
    expect(buildSkillRunPath('/repo', 'rca', 'PROJ-123')).toBe('/repo/output/rca/PROJ-123')
  })

  it('handles hyphenated skill names', () => {
    expect(buildSkillRunPath('/repo', 'explain-defect', 'PROJ-456')).toBe('/repo/output/explain-defect/PROJ-456')
  })

  it('is deterministic', () => {
    const a = buildSkillRunPath('/repo', 'rca', 'PROJ-123')
    const b = buildSkillRunPath('/repo', 'rca', 'PROJ-123')
    expect(a).toBe(b)
  })
})
