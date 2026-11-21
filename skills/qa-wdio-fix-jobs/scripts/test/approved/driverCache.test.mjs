// The chromedriver the sandboxed local run needs before it starts (ADR 0055, owner option A). WDIO's launcher
// (@wdio/utils setupDriver) checks <cacheDir>/chromedriver/<platform>-<Chrome build>/chromedriver-<folder>/chromedriver
// for the system Chrome's build, cacheDir defaulting to os.tmpdir() (the run's TMPDIR), and downloads it when missing:
// inside the sandbox that download is refused by the egress proxy (403). The driver is provisioned outside the sandbox
// into a shared versioned cache and staged into the run's TMPDIR in that layout.
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { buildOf, cftPlatform, driverCandidates, driverLayout, provisionRecord, sharedDriverRoot } from '../../lib/approved/driverCache.mjs'

const ARM = cftPlatform({ platform: 'darwin', arch: 'arm64' })

describe('buildOf', () => {
  it('the four-part build of a --version line', () => {
    expect(buildOf('Google Chrome 158.0.8127.37 \n')).toBe('158.0.8127.37')
    expect(buildOf('ChromeDriver 157.0.8103.38 (a733b5af-refs/branch-heads/8103@{#1034})')).toBe('157.0.8103.38')
  })

  it('null for anything else', () => {
    expect(buildOf('Google Chrome 158')).toBeNull()
    expect(buildOf(undefined)).toBeNull()
  })
})

describe('cftPlatform', () => {
  it('the Chrome for Testing platform of a Mac (the cache folder name and the download folder)', () => {
    expect(ARM).toEqual({ cache: 'mac_arm', folder: 'mac-arm64' })
    expect(cftPlatform({ platform: 'darwin', arch: 'x64' })).toEqual({ cache: 'mac', folder: 'mac-x64' })
  })

  it('null off macOS (the local run is refused there anyway)', () => {
    expect(cftPlatform({ platform: 'linux', arch: 'x64' })).toBeNull()
  })
})

describe('driverLayout', () => {
  it('the @puppeteer/browsers cache layout under a root, and the Chrome for Testing download URL', () => {
    expect(driverLayout({ root: '/r', build: '158.0.8127.37', platform: ARM })).toEqual({
      dir: '/r/chromedriver/mac_arm-158.0.8127.37',
      executable: '/r/chromedriver/mac_arm-158.0.8127.37/chromedriver-mac-arm64/chromedriver',
      url: 'https://storage.googleapis.com/chrome-for-testing-public/158.0.8127.37/mac-arm64/chromedriver-mac-arm64.zip',
    })
  })

  it('another download base (no trailing slash doubled)', () => {
    expect(driverLayout({ root: '/r', build: '1.2.3.4', platform: ARM, baseUrl: 'file:///zips/' }).url).toBe('file:///zips/1.2.3.4/mac-arm64/chromedriver-mac-arm64.zip')
  })
})

describe('sharedDriverRoot', () => {
  it('a versioned cache under the data root output/, outside every run folder', () => {
    expect(sharedDriverRoot('/data')).toBe(join('/data', 'output', 'qa-wdio-fix-jobs', 'browser-cache'))
  })
})

describe('driverCandidates', () => {
  it('the exact-build drivers already on the machine, in order: shared cache, WDIO\'s own cache, Selenium\'s cache', () => {
    expect(driverCandidates({ build: '158.0.8127.37', platform: ARM, sharedRoot: '/data/c', userTemp: '/var/T', home: '/Users/u' })).toEqual([
      { source: 'shared-cache', executable: '/data/c/chromedriver/mac_arm-158.0.8127.37/chromedriver-mac-arm64/chromedriver' },
      { source: 'wdio-cache', executable: '/var/T/chromedriver/mac_arm-158.0.8127.37/chromedriver-mac-arm64/chromedriver' },
      { source: 'selenium-cache', executable: '/Users/u/.cache/selenium/chromedriver/mac-arm64/158.0.8127.37/chromedriver' },
    ])
  })
})

describe('provisionRecord', () => {
  it('what local_runs.json keeps: Chrome, the staged driver (exact or not), the cache path', () => {
    expect(provisionRecord({ chrome: '/A/Chrome', build: '158.0.8127.37', driver: { source: 'download', executable: '/data/c/x/chromedriver', exact: true } })).toEqual({
      chrome: { path: '/A/Chrome', build: '158.0.8127.37' },
      chromedriver: { build: '158.0.8127.37', exact: true, source: 'download', path: '/data/c/x/chromedriver' },
    })
  })

  it('the service driver staged for a build it is not: build null, exact false', () => {
    expect(provisionRecord({ chrome: '/A/Chrome', build: '158.0.8127.37', driver: { source: 'service-driver', executable: '/w/chromedriver', exact: false } }).chromedriver)
      .toEqual({ build: null, exact: false, source: 'service-driver', path: '/w/chromedriver' })
  })

  it('no driver: chromedriver null (the reason kept)', () => {
    expect(provisionRecord({ chrome: '/A/Chrome', build: null, driver: null, reason: 'no system Chrome' }))
      .toEqual({ chrome: { path: '/A/Chrome', build: null }, chromedriver: null, reason: 'no system Chrome' })
  })
})
