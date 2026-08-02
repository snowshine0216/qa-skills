import { describe, expect, it } from 'vitest'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildPlaywrightConfig, decideBrowserRoute, openArgsWithConfig } from '../../lib/browser-session/browserLaunchConfig.mjs'
import { classifyCurlProbe, prepareBrowserConnectivity } from '../../lib/browser-session/browserConnectivity.mjs'

describe('browser launch connectivity decision', () => {
  it('distinguishes a reachable unhealthy host from transport failure', () => {
    for (const code of ['407', '502', '503', '504']) {
      expect(classifyCurlProbe({ status: 0, stdout: `${code}|https://env.example/login`, stderr: '' }))
        .toMatchObject({ ok: false, transport_reached: true, http_code: code, reached_origin: 'https://env.example' })
    }
    expect(classifyCurlProbe({ status: 0, stdout: '301|https://env.example/login', stderr: '' }))
      .toMatchObject({ ok: true, transport_reached: true, reached_origin: 'https://env.example' })
    expect(classifyCurlProbe({ status: 6, stdout: '000|', stderr: 'Could not resolve host' }))
      .toMatchObject({ ok: false, transport_reached: false, reached_origin: null })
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

  it('blocks on a directly reachable 5xx without switching to proxy', () => {
    expect(decideBrowserRoute({
      direct: { ok: false, transport_reached: true, http_code: '503' },
      proxy: { ok: true }, configuredProxy: 'http://proxy:8888',
    })).toMatchObject({ status: 'blocked', mode: 'direct-app-error', used_proxy: null })
  })

  it('does not probe or configure a proxy after the direct transport returns HTTP 503', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'qbt-connectivity-'))
    const probes = []
    const probe = async (_url, options) => {
      probes.push(options)
      return { ok: false, transport_reached: true, http_code: '503', reached_origin: 'https://env.example' }
    }
    try {
      await expect(prepareBrowserConnectivity({
        runDir, appUrl: 'https://env.example/MicroStrategyLibrary', configuredProxy: 'http://proxy:8888', probe,
      })).rejects.toMatchObject({ code: 'BROWSER_APP_UNHEALTHY' })
      expect(probes).toEqual([{ proxy: null }])
      expect(JSON.parse(readFileSync(join(runDir, 'context', 'playwright.config.json'), 'utf8'))
        .browser.launchOptions).not.toHaveProperty('proxy')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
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
