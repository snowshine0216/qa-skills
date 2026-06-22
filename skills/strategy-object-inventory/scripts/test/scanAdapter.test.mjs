import { describe, it, expect } from 'vitest'
import { assertBrowserAvailable, BrowserCaptureUnavailableError } from '../lib/scanAdapter.mjs'

describe('assertBrowserAvailable', () => {
  it('throws BROWSER_CAPTURE_UNAVAILABLE when the browser gate is off', () => {
    let err
    try { assertBrowserAvailable({ STRATEGY_OBJECT_INVENTORY_BROWSER: '0' }) } catch (e) { err = e }
    expect(err).toBeInstanceOf(BrowserCaptureUnavailableError)
    expect(err.code).toBe('BROWSER_CAPTURE_UNAVAILABLE')
  })

  it('does not throw when the gate is explicitly enabled', () => {
    expect(() => assertBrowserAvailable({ STRATEGY_OBJECT_INVENTORY_BROWSER: '1' })).not.toThrow()
  })
})
