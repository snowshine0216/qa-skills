import { describe, it, expect } from 'vitest'
import { expandMatrix, platformOf, BROWSER_PLATFORMS } from '../../lib/test-plan/matrixExpansion.mjs'

describe('matrix expansion', () => {
  it('keys the browser allowlist on the first token segment only', () => {
    expect(platformOf('Library-Dashboard-ModernGridViz')).toBe('Library')
    expect(BROWSER_PLATFORMS.has('Library')).toBe(true)
    expect(BROWSER_PLATFORMS.has('Workstation')).toBe(false)
  })
  it('treats Webstation (browser SPA) as a browser platform, distinct from Workstation desktop', () => {
    expect(BROWSER_PLATFORMS.has('Webstation')).toBe(true)
    expect(BROWSER_PLATFORMS.has('Workstation')).toBe(false)
    expect(platformOf('Webstation-Dashboard')).toBe('Webstation')
  })
  it('expands per-surface, routing non-browser platforms to manual execution units', () => {
    const units = expandMatrix({ matrix: [
      { surface: 'Library-Report', mode: 'authoring' },
      { surface: 'Webstation-Report', mode: 'authoring' },
      { surface: 'Workstation-Report', mode: 'authoring' },
      { surface: 'iOS-Dashboard', mode: 'consumption' },
    ] })
    expect(units).toEqual([
      { surface: 'Library-Report', mode: 'authoring', execution: 'browser' },
      { surface: 'Webstation-Report', mode: 'authoring', execution: 'browser' },
      { surface: 'Workstation-Report', mode: 'authoring', execution: 'manual' },
      { surface: 'iOS-Dashboard', mode: 'consumption', execution: 'manual' },
    ])
  })
  it('an empty matrix yields one default browser unit (backward compatible)', () => {
    expect(expandMatrix({ matrix: [] })).toEqual([{ surface: null, mode: null, execution: 'browser' }])
  })
})
