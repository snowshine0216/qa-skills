// The sandboxed run of the scheduler-run local headless run (ADR 0055, owner option A), I/O edge:
//   - a temp dir (canonical /private/…) holding the run's HOME (CFFIXED_USER_HOME too, so macOS frameworks and
//     chromedriver use it) and TMPDIR;
//   - the Chrome arguments of the run, CHROME_FLAGS + --proxy-server=<the egress proxy> (Chrome bypasses localhost
//     itself): --no-sandbox because Chrome's own seatbelt cannot initialise inside sandbox-exec ("sandbox
//     initialization failed: Operation not permitted"); the outer sandbox replaces it. They reach Chrome two ways,
//     because the WDIO config (which a fix may not change) sets the Chrome arguments itself:
//       * WDIO's chromedriver cache (os.tmpdir()/chromedriver = TMPDIR/chromedriver) holds the driver provisioned
//         outside the sandbox (driverCacheIo.mjs: WDIO's launcher downloads one when missing, and the sandbox has no
//         route to Google), copied in WDIO's layout, behind the chromedriver shim (chromedriverShim.mjs) that adds the
//         arguments to every new-session request; the shared cache itself stays out of the sandbox's reach;
//       * HOME/Applications/Google Chrome.app/…/Google Chrome, a wrapper a plain chromedriver finds before
//         /Applications (through CFFIXED_USER_HOME), starting the real Chrome with the arguments;
//   - the egress proxy admitting only the case's Library host(s) (egressProxy.mjs); node uses it through
//     NODE_USE_ENV_PROXY=1 + HTTP(S)_PROXY, NO_PROXY=localhost;
//   - `sandbox-exec -f <profile> <runner> <argv…>` with the SBPL profile (sandboxProfile.mjs), bounded by a timeout
//     (the process group is killed); the profile and the proxy decisions are saved to the evidence folder;
//   - the local TCP ports something already listens on (netstat, after the egress proxy started) are denied in the
//     profile, the proxy's own port excepted (localListeners.mjs, Checkpoint F M4).
// Only on macOS with /usr/bin/sandbox-exec: anywhere else the run is refused (no unsandboxed fallback).
import { execFile as execFileCallback, spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { chmod, copyFile, mkdir, mkdtemp, readdir, realpath, rename, rm, writeFile } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { driverLayout } from './driverCache.mjs'
import { startEgressProxy } from './egressProxy.mjs'
import { deniedLocalPorts, listeningPorts } from './localListeners.mjs'
import { sandboxProfile } from './sandboxProfile.mjs'

const execFile = promisify(execFileCallback)
const NETSTAT = '/usr/sbin/netstat'
export const SANDBOX_EXEC = '/usr/bin/sandbox-exec'
export const REAL_CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
export const CHROME_FLAGS = Object.freeze(['--no-sandbox'])

export const sandboxAvailable = () => process.platform === 'darwin' && existsSync(SANDBOX_EXEC)

const canonical = (path) => realpath(path).catch(() => path)

const SHIM = join(dirname(fileURLToPath(import.meta.url)), 'chromedriverShim.mjs')
const shellQuote = (s) => `'${String(s).replaceAll("'", "'\\''")}'`

/** The Chrome arguments of the sandboxed run. */
export const chromeArgs = (proxyPort) => [...CHROME_FLAGS, `--proxy-server=http://127.0.0.1:${proxyPort}`]

const writeExecutable = async (path, text) => {
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, text)
  await chmod(path, 0o755)
}

const writeChromeWrapper = (home, args) => writeExecutable(join(home, 'Applications', 'Google Chrome.app', 'Contents', 'MacOS', 'Google Chrome'),
  `#!/bin/sh\nexec ${shellQuote(REAL_CHROME)} ${args.map(shellQuote).join(' ')} "$@"\n`)

const driverBinaries = async (dir) => (await readdir(dir, { recursive: true, withFileTypes: true }).catch(() => []))
  .filter((e) => e.isFile() && e.name === 'chromedriver').map((e) => join(e.parentPath ?? e.path, e.name))

// WDIO's chromedriver cache (TMPDIR = os.tmpdir() of the run): the provisioned driver (stage, driverCacheIo.mjs)
// copied in WDIO's layout, each binary behind the shim.
const seedDriverCache = async (tmp, stage) => {
  const to = join(tmp, 'chromedriver')
  if (stage) {
    const target = driverLayout({ root: tmp, build: stage.build, platform: stage.platform }).executable
    await mkdir(dirname(target), { recursive: true })
    await copyFile(stage.executable, target)
    await chmod(target, 0o755)
  }
  await copyFile(SHIM, join(tmp, 'chromedriverShim.mjs'))
  for (const binary of await driverBinaries(to)) {
    await rename(binary, `${binary}.real`)
    await writeExecutable(binary, `#!/bin/sh\nexec ${shellQuote(process.execPath)} ${shellQuote(join(tmp, 'chromedriverShim.mjs'))} ${shellQuote(`${binary}.real`)} "$@"\n`)
  }
}

const proxyEnv = (port) => {
  const url = `http://127.0.0.1:${port}`
  return { NODE_USE_ENV_PROXY: '1', HTTP_PROXY: url, HTTPS_PROXY: url, http_proxy: url, https_proxy: url, NO_PROXY: 'localhost,127.0.0.1,::1,0.0.0.0', no_proxy: 'localhost,127.0.0.1,::1,0.0.0.0' }
}

const bounded = (file, args, { cwd, env, timeoutMs }) => new Promise((resolve) => {
  const child = spawn(file, args, { cwd, env, detached: true, stdio: ['ignore', 'pipe', 'pipe'] })
  const out = []
  child.stdout.on('data', (d) => out.push(d))
  child.stderr.on('data', (d) => out.push(d))
  let timedOut = false
  const timer = setTimeout(() => { timedOut = true; try { process.kill(-child.pid, 'SIGKILL') } catch { /* gone */ } }, timeoutMs)
  child.on('close', (status) => { clearTimeout(timer); resolve({ status: timedOut ? null : status, timedOut, output: Buffer.concat(out).toString('utf8') }) })
  child.on('error', (error) => { clearTimeout(timer); resolve({ status: null, timedOut: false, output: error.message }) })
})

// The TCP ports something listens on now, before the run starts (every user's sockets: netstat, not lsof).
const localListeningPorts = async () => listeningPorts((await execFile(NETSTAT, ['-an', '-p', 'tcp'], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 })).stdout)

/** The canonical paths of the profile (home, worktree, evidence, data root, the checkouts, the node install). */
export const sandboxPaths = async ({ worktree, evidenceDir, dataRoot, envRoots }) => ({
  home: await canonical(homedir()), worktree: await canonical(worktree), evidenceDir: await canonical(evidenceDir),
  dataRoot: await canonical(dataRoot), envRoots: await Promise.all(envRoots.map(canonical)),
  readable: [await canonical(join(dirname(process.execPath), '..'))], userTemp: await canonical(tmpdir()),
})

/**
 * Runs `runner argv…` (cwd, env) inside the sandbox. paths: sandboxPaths(); allow: the egress allow list; driver: the
 * provisioned chromedriver to stage ({ executable, build, platform }, driverCacheIo.mjs) or null.
 * @returns {Promise<{ status, timedOut, output, profile, decisions }>}
 */
export const runSandboxed = async ({ runner, argv, cwd, env, timeoutMs, paths, allow, driver = null }) => {
  const tmp = await canonical(await mkdtemp(join(tmpdir(), 'qa-wdio-fix-sbx-')))
  const home = join(tmp, 'home')
  const proxy = await startEgressProxy({ allow })
  try {
    const args = chromeArgs(proxy.port)
    await writeChromeWrapper(home, args)
    await seedDriverCache(tmp, driver)
    const profile = sandboxProfile({ ...paths, tmp, deniedLocalPorts: deniedLocalPorts(await localListeningPorts(), [proxy.port]) })
    const profilePath = join(tmp, 'profile.sb')
    await writeFile(profilePath, profile)
    const runEnv = { ...env, HOME: home, CFFIXED_USER_HOME: home, TMPDIR: tmp, QA_WDIO_FIX_CHROME_ARGS: JSON.stringify(args), ...proxyEnv(proxy.port) }
    const result = await bounded(SANDBOX_EXEC, ['-f', profilePath, runner, ...argv], { cwd, env: runEnv, timeoutMs })
    return { ...result, profile, decisions: proxy.decisions() }
  } finally {
    await proxy.close()
    await rm(tmp, { recursive: true, force: true })
  }
}
