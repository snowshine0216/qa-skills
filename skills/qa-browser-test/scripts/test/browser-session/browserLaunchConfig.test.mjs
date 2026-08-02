import { describe, expect, it } from 'vitest'
import { buildPlaywrightConfig, decideBrowserRoute, openArgsWithConfig } from '../../lib/browser-session/browserLaunchConfig.mjs'
import { classifyCurlProbe } from '../../lib/browser-session/browserConnectivity.mjs'

describe('browser launch connectivity decision', () => {
  it('rejects proxy-auth and gateway responses instead of claiming the environment was reached', () => {
    for (const code of ['407', '502', '503', '504']) {
      expect(classifyCurlProbe({ status: 0, stdout: `${code}|https://env.example/login`, stderr: '' }))
        .toMatchObject({ ok: false, http_code: code, reached_origin: null })
    }
    expect(classifyCurlProbe({ status: 0, stdout: '301|https://env.example/login', stderr: '' }))
      .toMatchObject({ ok: true, reached_origin: 'https://env.example' })
  })
  it('uses direct connectivity and omits a configured proxy when direct succeeds', () => {
    expect(decideBrowserRoute({ direct: { ok: true }, proxy: null, configuredProxy: 'http://proxy:8888' }))
      .toMatchObject({ status: 'ready', mode: 'direct', used_proxy: null })
  })

  it('uses the configured proxy only after direct failure and proxy success', () => {
    expect(decideBrowserRoute({ direct: { ok: false }, proxy: { ok: true }, configuredProxy: 'http://proxy:8888' }))
      .toMatchObject({ status: 'ready', mode: 'proxy', used_proxy: 'http://proxy:8888' })
  })

  it('blocks when neither direct nor proxy can reach the host', () => {
    expect(decideBrowserRoute({ direct: { ok: false }, proxy: { ok: false }, configuredProxy: 'http://proxy:8888' }))
      .toMatchObject({ status: 'blocked', mode: 'unreachable' })
  })
})

describe('playwright config', () => {
  it('pins Chrome, TLS handling, viewport, and includes proxy only when selected', () => {
    expect(buildPlaywrightConfig({ usedProxy: null }).browser.launchOptions).not.toHaveProperty('proxy')
    expect(buildPlaywrightConfig({ usedProxy: 'http://proxy:8888' })).toMatchObject({ browser: {
      contextOptions: { ignoreHTTPSErrors: true, viewport: { width: 1680, height: 1050 } },
      launchOptions: { channel: 'chrome', proxy: { server: 'http://proxy:8888' } },
    } })
  })

  it('places the run-local config before the open command', () => {
    expect(openArgsWithConfig({ session: 'lane-1', configPath: '/run/context/playwright.config.json', headed: true }))
      .toEqual(['-s=lane-1', '--config=/run/context/playwright.config.json', 'open', '--headed'])
  })
})
