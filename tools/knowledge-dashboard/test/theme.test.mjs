import { describe, expect, it } from 'vitest'
import { applyTheme, nextTheme, normalizeTheme, readStoredTheme, writeStoredTheme } from '../static/theme.js'

describe('knowledge dashboard theme', () => {
  it('defaults missing and invalid values to dark', () => {
    expect(normalizeTheme()).toBe('dark')
    expect(normalizeTheme('system')).toBe('dark')
    expect(normalizeTheme('light')).toBe('light')
  })

  it('toggles exact themes', () => {
    expect(nextTheme('dark')).toBe('light')
    expect(nextTheme('light')).toBe('dark')
  })

  it('survives storage failures', () => {
    const broken = { getItem: () => { throw new Error('denied') }, setItem: () => { throw new Error('denied') } }
    expect(readStoredTheme(broken)).toBe('dark')
    expect(writeStoredTheme(broken, 'light')).toBe(false)
  })

  it('applies normalized state without replacing the root object', () => {
    const root = { dataset: {} }
    expect(applyTheme(root, 'light')).toBe('light')
    expect(root.dataset.theme).toBe('light')
  })
})
