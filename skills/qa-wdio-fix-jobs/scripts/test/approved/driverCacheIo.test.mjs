// The chromedriver provisioning of the sandboxed local run, outside the sandbox (ADR 0055, owner option A): the system
// Chrome's build, then the first exact-build driver of the shared cache / WDIO's cache / Selenium's cache (copied into
// the shared cache), else the Chrome for Testing download into the shared cache, else the WDIO service's own driver
// (node_modules/chromedriver) staged for that build (exact false). Real temp dirs, a fake Chrome, a file:// zip.
import { execFileSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { SMALL_BINARY_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { driverLayout } from '../../lib/approved/driverCache.mjs'
import { provisionDriver } from '../../lib/approved/driverCacheIo.mjs'

const BUILD = '158.0.8127.37'
const PLATFORM = { platform: 'darwin', arch: 'arm64' }
const ARM = { cache: 'mac_arm', folder: 'mac-arm64' }
const roots = []
afterEach(() => {
  for (const r of roots.splice(0)) rmSync(r, { recursive: true, force: true })
})

const executable = (path, text) => {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, text)
  chmodSync(path, 0o755)
}

const setup = () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'driver-cache-')))
  roots.push(root)
  const chrome = join(root, 'Chrome')
  executable(chrome, `#!/bin/sh\necho "Google Chrome ${BUILD} "\n`)
  const zips = join(root, 'zips')
  const base = { dataRoot: join(root, 'data'), chrome, host: PLATFORM, home: join(root, 'home'), userTemp: join(root, 'T'), baseUrl: `file://${zips}`, env: { PATH: '/usr/bin:/bin' } }
  return { root, zips, base, shared: driverLayout({ root: join(root, 'data', 'output', 'qa-wdio-fix-jobs', 'browser-cache'), build: BUILD, platform: ARM }).executable }
}

const publishZip = (zips, text) => {
  const src = join(zips, 'src', 'chromedriver-mac-arm64')
  executable(join(src, 'chromedriver'), text)
  mkdirSync(join(zips, BUILD, 'mac-arm64'), { recursive: true })
  execFileSync('/usr/bin/ditto', ['-c', '-k', '--keepParent', src, join(zips, BUILD, 'mac-arm64', 'chromedriver-mac-arm64.zip')], { timeout: SMALL_BINARY_TIMEOUT_MS })
}

describe.skipIf(process.platform !== 'darwin')('provisionDriver', () => {
  it('the shared cache already holds the build: used as is, nothing downloaded', async () => {
    const { base, shared } = setup()
    executable(shared, '#!/bin/sh\necho cached\n')
    const out = await provisionDriver(base)
    expect(out.record).toEqual({ chrome: { path: base.chrome, build: BUILD }, chromedriver: { build: BUILD, exact: true, source: 'shared-cache', path: shared } })
    expect(out.stage).toEqual({ executable: shared, build: BUILD, platform: ARM })
  })

  it('WDIO\'s own cache holds the build: copied into the shared cache (executable)', async () => {
    const { base, shared } = setup()
    executable(driverLayout({ root: base.userTemp, build: BUILD, platform: ARM }).executable, '#!/bin/sh\necho wdio\n')
    const out = await provisionDriver(base)
    expect(out.record.chromedriver).toMatchObject({ source: 'wdio-cache', exact: true, path: shared })
    expect(execFileSync(shared, { encoding: 'utf8', timeout: SMALL_BINARY_TIMEOUT_MS })).toBe('wdio\n')
  })

  it('nothing on the machine: the Chrome for Testing zip is downloaded and unpacked into the shared cache', async () => {
    const { base, zips, shared } = setup()
    publishZip(zips, '#!/bin/sh\necho downloaded\n')
    const out = await provisionDriver(base)
    expect(out.record.chromedriver).toEqual({ build: BUILD, exact: true, source: 'download', path: shared })
    expect(execFileSync(shared, { encoding: 'utf8', timeout: SMALL_BINARY_TIMEOUT_MS })).toBe('downloaded\n')
  })

  it('the download fails: the WDIO service\'s own driver is staged for the build (exact false, the reason kept)', async () => {
    const { base, root } = setup()
    const serviceDriver = join(root, 'wt', 'node_modules', 'chromedriver', 'lib', 'chromedriver', 'chromedriver')
    executable(serviceDriver, '#!/bin/sh\necho service\n')
    const out = await provisionDriver({ ...base, serviceDriver })
    expect(out.record.chromedriver).toEqual({ build: null, exact: false, source: 'service-driver', path: serviceDriver })
    expect(out.record.reason).toMatch(new RegExp(`no chromedriver ${BUILD.replaceAll('.', '\\.')}.*download failed`))
    // curl's own message (here: the zip is not at the file:// base), not the command line
    expect(out.record.reason).toMatch(/download failed \(curl: \(37\)/)
    expect(out.stage).toEqual({ executable: serviceDriver, build: BUILD, platform: ARM })
    expect(existsSync(join(base.dataRoot, 'output', 'qa-wdio-fix-jobs', 'browser-cache', 'chromedriver', `mac_arm-${BUILD}`))).toBe(false)
  })

  it('no system Chrome: nothing staged, the reason kept', async () => {
    const { base, root } = setup()
    const out = await provisionDriver({ ...base, chrome: join(root, 'missing') })
    expect(out).toMatchObject({ stage: null, record: { chrome: { build: null }, chromedriver: null, reason: expect.stringMatching(/no system Chrome/) } })
  })

  it('the record holds no secret of the environment', async () => {
    const { base, shared } = setup()
    executable(shared, '#!/bin/sh\n')
    const out = await provisionDriver({ ...base, env: { ...base.env, GH_TOKEN: 'gh-secret-value-123' } })
    expect(JSON.stringify(out.record)).not.toContain('gh-secret-value-123')
    expect(readFileSync(shared, 'utf8')).toBe('#!/bin/sh\n')
  })
})
