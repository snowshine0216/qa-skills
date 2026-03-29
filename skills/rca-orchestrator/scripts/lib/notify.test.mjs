import { describe, it, expect } from 'vitest'
import { buildNotificationText } from './notify.mjs'

describe('buildNotificationText', () => {
  it('includes the run date in the output', () => {
    const text = buildNotificationText('## Results\n\n| Total | 5 |', '2026-03-29', false)
    expect(text).toContain('2026-03-29')
  })

  it('includes summary content', () => {
    const text = buildNotificationText('Total issues: 3\nPublished: 2', '2026-03-29', false)
    expect(text).toContain('Total issues: 3')
  })

  it('marks dry-run mode in text', () => {
    const text = buildNotificationText('Summary here', '2026-03-29', true)
    expect(text).toMatch(/dry.run/i)
  })

  it('does not mark dry-run when false', () => {
    const text = buildNotificationText('Summary here', '2026-03-29', false)
    expect(text).not.toMatch(/dry.run/i)
  })

  it('is deterministic — same input produces same output', () => {
    const a = buildNotificationText('content', '2026-03-29', false)
    const b = buildNotificationText('content', '2026-03-29', false)
    expect(a).toBe(b)
  })
})
