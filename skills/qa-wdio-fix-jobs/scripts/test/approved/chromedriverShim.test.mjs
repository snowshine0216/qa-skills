// ADR 0055 / option A: Chrome's own seatbelt cannot start inside sandbox-exec, and the WDIO config (which the fix may not
// change) sets the Chrome arguments, so the sandboxed run's chromedriver is a shim that adds the run's Chrome arguments
// (--no-sandbox, --proxy-server=<egress proxy>) to every new-session request before the real chromedriver sees it.
import { describe, expect, it } from 'vitest'
import { withChromeArgs } from '../../lib/approved/chromedriverShim.mjs'

const EXTRA = ['--no-sandbox', '--proxy-server=http://127.0.0.1:5555']

describe('withChromeArgs', () => {
  it('adds the arguments to alwaysMatch goog:chromeOptions, keeping the ones WDIO set', () => {
    const body = JSON.stringify({ capabilities: { alwaysMatch: { browserName: 'chrome', 'goog:chromeOptions': { args: ['headless', 'window-size=1200,800'], prefs: { a: 1 } } } } })
    expect(JSON.parse(withChromeArgs(body, EXTRA))).toEqual({ capabilities: { alwaysMatch: { browserName: 'chrome', 'goog:chromeOptions': { args: ['headless', 'window-size=1200,800', ...EXTRA], prefs: { a: 1 } } } } })
  })

  it('adds them to each firstMatch entry and to legacy desiredCapabilities, creating chromeOptions when missing', () => {
    const body = JSON.stringify({ capabilities: { firstMatch: [{ browserName: 'chrome' }] }, desiredCapabilities: { browserName: 'chrome', 'goog:chromeOptions': { args: [] } } })
    const out = JSON.parse(withChromeArgs(body, EXTRA))
    expect(out.capabilities.firstMatch[0]['goog:chromeOptions'].args).toEqual(EXTRA)
    expect(out.desiredCapabilities['goog:chromeOptions'].args).toEqual(EXTRA)
  })

  it('does not duplicate an argument already present; leaves a body that is not JSON untouched', () => {
    const body = JSON.stringify({ capabilities: { alwaysMatch: { 'goog:chromeOptions': { args: ['--no-sandbox'] } } } })
    expect(JSON.parse(withChromeArgs(body, EXTRA)).capabilities.alwaysMatch['goog:chromeOptions'].args).toEqual(EXTRA)
    expect(withChromeArgs('not json', EXTRA)).toBe('not json')
  })
})
