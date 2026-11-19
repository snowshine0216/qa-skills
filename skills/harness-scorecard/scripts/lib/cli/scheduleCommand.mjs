// `schedule install | uninstall | status` — twice-daily collect via a per-user LaunchAgent.
// I/O edge: writes one plist under ~/Library/LaunchAgents and calls launchctl (injected in tests).
import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, userInfo } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildPlist, buildWrapper, formatTime } from '../../../../../lib/schedule/plist.mjs'

export const LABEL = 'com.qa-skills.harness-scorecard.collect'
export const DEFAULT_TIMES = Object.freeze([{ hour: 9, minute: 0 }, { hour: 15, minute: 0 }])
const WRAPPER_COMMENT = 'harness-scorecard twice-daily collect (written by run.sh schedule install)'

const RUN_MJS = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'run.mjs')
const LAUNCHCTL_TIMEOUT_MS = 30 * 1000
// Passed through so Jira / gh calls behave as in the owner's shell (no secrets here).
const PASSED_ENV = ['PATH', 'HOME', 'HTTP_PROXY', 'HTTPS_PROXY', 'NO_PROXY', 'http_proxy', 'https_proxy', 'no_proxy', 'NVM_DIR']

const realLaunchctl = (args) => {
  const r = spawnSync('launchctl', args, { encoding: 'utf8', timeout: LAUNCHCTL_TIMEOUT_MS })
  return { status: r.status ?? 1, stdout: r.stdout ?? '', stderr: r.stderr ?? '' }
}

const defaults = () => ({ home: homedir(), uid: userInfo().uid, env: process.env, node: process.execPath, launchctl: realLaunchctl })
const plistPathOf = (home) => join(home, 'Library', 'LaunchAgents', `${LABEL}.plist`)
const wrapperPathOf = (home) => join(home, 'Library', 'Application Support', 'qa-skills', 'harness-scorecard', 'collect.sh')
const times = DEFAULT_TIMES.map(formatTime)

const install = (paths, deps) => {
  const plist = plistPathOf(deps.home)
  const wrapper = wrapperPathOf(deps.home)
  const env = { ...Object.fromEntries(PASSED_ENV.map((k) => [k, deps.env[k]])), QA_SKILLS_MAIN_ROOT: paths.root }
  mkdirSync(dirname(plist), { recursive: true })
  mkdirSync(dirname(wrapper), { recursive: true })
  mkdirSync(join(paths.dir, 'logs'), { recursive: true })
  writeFileSync(wrapper, buildWrapper({ comment: WRAPPER_COMMENT, argv: [deps.node, RUN_MJS, 'collect'] }))
  chmodSync(wrapper, 0o755)
  writeFileSync(plist, buildPlist({ label: LABEL, wrapper, logFile: join(paths.dir, 'logs', 'collect.log'), env, times: DEFAULT_TIMES }))
  deps.launchctl(['bootout', `gui/${deps.uid}/${LABEL}`]) // not loaded yet is fine
  const boot = deps.launchctl(['bootstrap', `gui/${deps.uid}`, plist])
  if (boot.status !== 0) return { exitCode: 2, error: 'LAUNCHCTL_BOOTSTRAP_FAILED', detail: (boot.stderr ?? '').trim().slice(0, 200), plist }
  return { exitCode: 0, installed: true, plist, wrapper, runMjs: RUN_MJS, times }
}

const uninstall = (deps) => {
  deps.launchctl(['bootout', `gui/${deps.uid}/${LABEL}`])
  rmSync(plistPathOf(deps.home), { force: true })
  rmSync(wrapperPathOf(deps.home), { force: true })
  return { exitCode: 0, installed: false }
}

const status = (deps) => {
  const plist = plistPathOf(deps.home)
  const loaded = deps.launchctl(['print', `gui/${deps.uid}/${LABEL}`]).status === 0
  return { exitCode: 0, installed: existsSync(plist), loaded, plist, times }
}

export const scheduleCommand = async (paths, [action] = [], injected = {}) => {
  const deps = { ...defaults(), ...injected }
  if (action === 'install') return install(paths, deps)
  if (action === 'uninstall') return uninstall(deps)
  if (action === 'status') return status(deps)
  return { exitCode: 1, error: 'UNKNOWN_SCHEDULE_ACTION', usage: 'schedule <install|uninstall|status>' }
}
