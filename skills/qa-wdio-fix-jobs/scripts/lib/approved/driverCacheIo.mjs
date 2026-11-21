// The chromedriver provisioning of the sandboxed local run (ADR 0055, owner option A), I/O edge, run by the local-run
// process OUTSIDE the sandbox before the first run (driverCache.mjs says why WDIO wants it):
//   1. the system Chrome's build (`<chrome> --version`); none → nothing staged;
//   2. the first exact-build driver of the shared cache, WDIO's own cache (the user's os.tmpdir()) or Selenium's cache,
//      copied into the shared cache (<dataRoot>/output/qa-wdio-fix-jobs/browser-cache);
//   3. else the Chrome for Testing zip of that build (curl through the caller's proxy variables, unpacked by ditto)
//      into the shared cache;
//   4. else the WDIO chromedriver service's own driver (node_modules/chromedriver: the driver the config actually runs
//      the session with; never executed here) staged for that build, exact false: WDIO's launcher only checks that the
//      file exists.
// Returns { record (local_runs.json: versions and paths), stage ({ executable, build, platform } for runSandboxed) }.
import { execFile as execFileCallback } from 'node:child_process'
import { access, chmod, constants, copyFile, mkdir, mkdtemp, rename, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { buildOf, cftPlatform, driverCandidates, driverLayout, provisionRecord, sharedDriverRoot } from './driverCache.mjs'

const execFile = promisify(execFileCallback)
const DITTO = '/usr/bin/ditto'
const CURL = '/usr/bin/curl'
const DOWNLOAD_TIMEOUT_S = 120
const PROXY_KEYS = Object.freeze(['HTTP_PROXY', 'HTTPS_PROXY', 'NO_PROXY', 'http_proxy', 'https_proxy', 'no_proxy', 'ALL_PROXY', 'all_proxy'])

const firstLine = (text) => String(text ?? '').trim().split('\n')[0]
const runnable = (path) => access(path, constants.X_OK).then(() => true, () => false)
const pick = (env, keys) => Object.fromEntries(keys.filter((k) => env[k] !== undefined).map((k) => [k, env[k]]))

const chromeBuild = async (chrome) => {
  try {
    return buildOf((await execFile(chrome, ['--version'], { encoding: 'utf8', timeout: 20000, env: { PATH: '/usr/bin:/bin' } })).stdout)
  } catch {
    return null
  }
}

const firstPresent = async (candidates) => {
  for (const candidate of candidates) if (await runnable(candidate.executable)) return candidate
  return null
}

const copyInto = async (from, to) => {
  await mkdir(join(to, '..'), { recursive: true })
  await copyFile(from, to)
  await chmod(to, 0o755)
}

const download = async ({ layout, platform, sharedRoot, env }) => {
  await mkdir(sharedRoot, { recursive: true })
  const tmp = await mkdtemp(join(sharedRoot, '.download-'))
  try {
    const zip = join(tmp, 'driver.zip')
    await execFile(CURL, ['-fsSL', '--connect-timeout', '15', '--max-time', String(DOWNLOAD_TIMEOUT_S), '-o', zip, layout.url],
      { env: { PATH: '/usr/bin:/bin', ...pick(env, PROXY_KEYS) }, timeout: (DOWNLOAD_TIMEOUT_S + 30) * 1000 })
    await execFile(DITTO, ['-x', '-k', zip, join(tmp, 'x')])
    const folder = `chromedriver-${platform.folder}`
    if (!(await runnable(join(tmp, 'x', folder, 'chromedriver')))) return `the zip of ${layout.url} holds no ${folder}/chromedriver`
    await mkdir(layout.dir, { recursive: true })
    await rename(join(tmp, 'x', folder), join(layout.dir, folder))
    return null
  } catch (error) {
    return firstLine(error.stderr) || firstLine(error.message ?? error)
  } finally {
    await rm(tmp, { recursive: true, force: true })
  }
}

const exactDriver = async ({ build, platform, sharedRoot, userTemp, home, baseUrl, env }) => {
  const layout = driverLayout({ root: sharedRoot, build, platform, baseUrl })
  const found = await firstPresent(driverCandidates({ build, platform, sharedRoot, userTemp, home }))
  if (found && found.source !== 'shared-cache') await copyInto(found.executable, layout.executable)
  if (found) return { driver: { source: found.source, executable: layout.executable, exact: true } }
  const failed = await download({ layout, platform, sharedRoot, env })
  return failed ? { failed } : { driver: { source: 'download', executable: layout.executable, exact: true } }
}

const fallback = async (serviceDriver, build, failed) => {
  const reason = `no chromedriver ${build} on the machine and its download failed (${failed})`
  return serviceDriver && (await runnable(serviceDriver))
    ? { driver: { source: 'service-driver', executable: serviceDriver, exact: false }, reason }
    : { driver: null, reason: `${reason}; no WDIO service driver either` }
}

/**
 * @param {{ dataRoot, chrome, serviceDriver?, host: { platform, arch }, home, userTemp, baseUrl?, env }} input
 * @returns {Promise<{ record: object, stage: { executable, build, platform } | null }>}
 */
export const provisionDriver = async ({ dataRoot, chrome, serviceDriver, host, home, userTemp, baseUrl, env }) => {
  const platform = cftPlatform(host)
  const build = platform ? await chromeBuild(chrome) : null
  if (!platform || !build) return { record: provisionRecord({ chrome, build: null, driver: null, reason: platform ? `no system Chrome at ${chrome}` : 'not a Chrome for Testing Mac platform' }), stage: null }
  const exact = await exactDriver({ build, platform, sharedRoot: sharedDriverRoot(dataRoot), userTemp, home, baseUrl, env })
  const { driver, reason } = exact.driver ? exact : await fallback(serviceDriver, build, exact.failed)
  return { record: provisionRecord({ chrome, build, driver, reason }), stage: driver ? { executable: driver.executable, build, platform } : null }
}
