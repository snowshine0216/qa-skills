import { describe, expect, it } from 'vitest'
import { formatFreshness } from '../../../static/format-freshness.mjs'
import { renderShell } from '../../../static/render-shell.mjs'

describe('formatFreshness', () => {
  it('prints Asia/Shanghai wall time for a known UTC instant', () => {
    const formatted = formatFreshness('2026-08-17T09:31:15.856Z')
    expect(formatted).toContain('2026-08-17')
    expect(formatted).toContain('17:31:15')
    expect(formatted).not.toContain('09:31')
    expect(formatted).toBe('2026-08-17 17:31:15 CST')
  })

  it('returns unknown for empty input', () => {
    expect(formatFreshness(null)).toBe('unknown')
    expect(formatFreshness(undefined)).toBe('unknown')
    expect(formatFreshness('')).toBe('unknown')
  })

  it('returns the original value when the instant is unparseable', () => {
    expect(formatFreshness('now')).toBe('now')
  })
})

describe('renderShell freshness', () => {
  it('shows formatted Shanghai freshness in the masthead', () => {
    const shell = renderShell({ view: 'live', freshness: '2026-08-17T09:31:15.856Z' })
    expect(shell).toContain('Jira freshness 2026-08-17 17:31:15 CST')
    expect(shell).not.toContain('09:31')
    expect(shell).not.toContain('2026-08-17T09:31:15.856Z')
  })

  it('renders unparseable freshness without throwing', () => {
    expect(() => renderShell({ view: 'live', freshness: 'now' })).not.toThrow()
    const shell = renderShell({ view: 'live', freshness: 'now' })
    expect(shell).toMatch(/Jira freshness (now|unknown)/)
  })
})
