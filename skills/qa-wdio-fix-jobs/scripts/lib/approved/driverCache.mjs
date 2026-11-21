// The chromedriver of the sandboxed local run (ADR 0055, owner option A), pure. WDIO's launcher (@wdio/utils
// setupDriver, run whatever driver service the config uses) looks for a chromedriver of the system Chrome's build at
// <cacheDir>/chromedriver/<platform>-<build>/chromedriver-<folder>/chromedriver, cacheDir defaulting to os.tmpdir()
// (the run's TMPDIR), and downloads it from Chrome for Testing when missing: inside the sandbox the egress proxy
// refuses that download (403, live 2026-11-21). So the driver is provisioned outside the sandbox (driverCacheIo.mjs)
// into a shared versioned cache under the data root and staged into the run's TMPDIR in this layout:
//   buildOf           the four-part build of a `--version` line
//   cftPlatform       the Chrome for Testing platform of a Mac ({ cache folder name, download folder }), null elsewhere
//   driverLayout      the cache layout under a root and the download URL of a build
//   sharedDriverRoot  <dataRoot>/output/qa-wdio-fix-jobs/browser-cache
//   driverCandidates  the exact-build drivers that may already be on the machine, in order
//   provisionRecord   what local_runs.json keeps (versions and paths, no secret)
import { join } from 'node:path'

export const CFT_BASE_URL = 'https://storage.googleapis.com/chrome-for-testing-public'
const PLATFORMS = Object.freeze({ arm64: { cache: 'mac_arm', folder: 'mac-arm64' }, x64: { cache: 'mac', folder: 'mac-x64' } })

export const buildOf = (text) => /\b(\d+\.\d+\.\d+\.\d+)\b/.exec(String(text ?? ''))?.[1] ?? null

export const cftPlatform = ({ platform, arch }) => (platform === 'darwin' && PLATFORMS[arch] ? { ...PLATFORMS[arch] } : null)

export const driverLayout = ({ root, build, platform, baseUrl = CFT_BASE_URL }) => {
  const dir = join(root, 'chromedriver', `${platform.cache}-${build}`)
  const zip = `chromedriver-${platform.folder}`
  return { dir, executable: join(dir, zip, 'chromedriver'), url: `${baseUrl.replace(/\/+$/, '')}/${build}/${platform.folder}/${zip}.zip` }
}

export const sharedDriverRoot = (dataRoot) => join(dataRoot, 'output', 'qa-wdio-fix-jobs', 'browser-cache')

export const driverCandidates = ({ build, platform, sharedRoot, userTemp, home }) => [
  { source: 'shared-cache', executable: driverLayout({ root: sharedRoot, build, platform }).executable },
  { source: 'wdio-cache', executable: driverLayout({ root: userTemp, build, platform }).executable },
  { source: 'selenium-cache', executable: join(home, '.cache', 'selenium', 'chromedriver', platform.folder, build, 'chromedriver') },
]

export const provisionRecord = ({ chrome, build, driver, reason }) => ({
  chrome: { path: chrome, build },
  chromedriver: driver ? { build: driver.exact ? build : null, exact: driver.exact, source: driver.source, path: driver.executable } : null,
  ...(reason ? { reason } : {}),
})
