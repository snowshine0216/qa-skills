import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  applyTheme, nextTheme, normalizeTheme, readStoredTheme, readThemePreference,
  themeToggleLabel, writeStoredTheme, writeThemePreference,
} from '../static/theme.js'

const css = readFileSync(new URL('../static/theme.css', import.meta.url), 'utf8')
const styles = readFileSync(new URL('../static/styles.css', import.meta.url), 'utf8')
const token = (theme, name) => css.match(new RegExp(`\\[data-theme='${theme}'\\] \\{[\\s\\S]*?${name}: (#[0-9a-f]{6})`, 'i'))?.[1]
const luminance = hex => {
  const channels = hex.match(/[0-9a-f]{2}/gi).map(value => parseInt(value, 16) / 255)
    .map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2]
}
const contrast = (foreground, background) => {
  const values = [luminance(foreground), luminance(background)].sort((a, b) => b - a)
  return (values[0] + 0.05) / (values[1] + 0.05)
}

describe('knowledge dashboard theme', () => {
  it('maps direct inline actions to existing semantic theme tokens', () => {
    expect(styles).toMatch(/review-action--positive[\s\S]*var\(--green\)/)
    expect(styles).toMatch(/review-action--warning[\s\S]*var\(--amber\)/)
    expect(styles).toMatch(/review-action--destructive[\s\S]*var\(--red\)/)
    expect(styles).not.toMatch(/review-action[^}]*#(?:f90|ff9800|orange)/i)
  })

  it('defaults missing and invalid values to dark', () => {
    expect(normalizeTheme()).toBe('dark')
    expect(normalizeTheme('system')).toBe('dark')
    expect(normalizeTheme('light')).toBe('light')
  })

  it('toggles exact themes', () => {
    expect(nextTheme('dark')).toBe('light')
    expect(nextTheme('light')).toBe('dark')
  })

  it('describes the icon-only control by its next theme', () => {
    expect(themeToggleLabel('dark')).toBe('Switch to light theme')
    expect(themeToggleLabel('light')).toBe('Switch to dark theme')
  })

  it('survives storage failures', () => {
    const broken = { getItem: () => { throw new Error('denied') }, setItem: () => { throw new Error('denied') } }
    expect(readStoredTheme(broken)).toBe('dark')
    expect(writeStoredTheme(broken, 'light')).toBe(false)
  })

  it('guards access to a throwing global storage property getter', () => {
    const scope = Object.defineProperty({}, 'localStorage', { get: () => { throw new DOMException('denied', 'SecurityError') } })

    expect(readThemePreference(scope)).toBe('dark')
    expect(writeThemePreference(scope, 'light')).toBe(false)
  })

  it('applies normalized state without replacing the root object', () => {
    const root = { dataset: {} }
    expect(applyTheme(root, 'light')).toBe('light')
    expect(root.dataset.theme).toBe('light')
  })

  it.each(['dark', 'light'])('%s metadata and current-step tokens meet WCAG AA contrast', theme => {
    expect(contrast(token(theme, '--muted'), token(theme, '--surface'))).toBeGreaterThanOrEqual(4.5)
    expect(contrast(token(theme, '--on-accent'), token(theme, '--blue-strong'))).toBeGreaterThanOrEqual(4.5)
  })
})
