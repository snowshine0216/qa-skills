import { describe, it, expect } from 'vitest'
import { badge, classCellText, classColor } from '../../lib/render/badge.mjs'

describe('badge', () => {
  it('uses the contract colors and the exact token', () => {
    expect(badge('POSSIBLE PROD', null)).toBe('<span class="badge" style="color:#b3261e;background:#fdecea;border-color:#b3261e">POSSIBLE PROD</span>')
    expect(badge('NOT ASSESSED', null)).toBe('<span class="badge" style="color:#777;background:#f3f3f3;border-color:#777">NOT ASSESSED</span>')
  })

  it('renders KNOWN as KNOWN (<ref>)', () => {
    expect(classCellText('KNOWN', 'BCIN-10526')).toBe('KNOWN (BCIN-10526)')
    expect(badge('KNOWN', 'K-0007')).toContain('>KNOWN (K-0007)</span>')
  })

  it('gives the class fg as the card border color', () => {
    expect(classColor('SCRIPT')).toBe('#1f5fbf')
    expect(classColor('ENV')).toBe('#555')
  })
})
