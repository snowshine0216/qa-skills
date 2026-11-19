// I/O edge for the per-profile LaunchAgent: write the wrapper and plist, (re)load it with launchctl,
// remove it, or report its state. launchctl, home and uid are injected (tests use a temp HOME and a
// fake launchctl). The documents themselves are built by agentSpec.mjs (pure).
import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { agentDocuments, agentFiles, agentLabel } from './agentSpec.mjs'

const LAUNCHCTL_TIMEOUT_MS = 30 * 1000

export const realLaunchctl = (args) => {
  const r = spawnSync('launchctl', args, { encoding: 'utf8', timeout: LAUNCHCTL_TIMEOUT_MS })
  return { status: r.status ?? 1, stdout: r.stdout ?? '', stderr: r.stderr ?? '' }
}

const target = (deps, profile) => `gui/${deps.uid}/${agentLabel(profile)}`

/** Write + (re)load the agent of `profile` firing daily at `at`. */
export const installAgent = ({ profile, at, dataRoot, program }, deps) => {
  const docs = agentDocuments({ profile, at, home: deps.home, dataRoot, env: deps.env, program, node: deps.node ?? process.execPath })
  mkdirSync(dirname(docs.files.plist), { recursive: true })
  mkdirSync(dirname(docs.files.wrapper), { recursive: true })
  mkdirSync(dirname(docs.logs.out), { recursive: true })
  writeFileSync(docs.files.wrapper, docs.wrapperText)
  chmodSync(docs.files.wrapper, 0o755)
  writeFileSync(docs.files.plist, docs.plistText)
  deps.launchctl(['bootout', target(deps, profile)]) // not loaded yet is fine
  const boot = deps.launchctl(['bootstrap', `gui/${deps.uid}`, docs.files.plist])
  if (boot.status !== 0) return { ok: false, error: 'LAUNCHCTL_BOOTSTRAP_FAILED', detail: (boot.stderr ?? '').trim().slice(0, 200), plist: docs.files.plist }
  return { ok: true, label: docs.label, plist: docs.files.plist, wrapper: docs.files.wrapper, logs: docs.logs }
}

export const uninstallAgent = (profile, deps) => {
  deps.launchctl(['bootout', target(deps, profile)])
  const files = agentFiles(deps.home, profile)
  rmSync(files.plist, { force: true })
  rmSync(files.wrapper, { force: true })
  return { label: agentLabel(profile), ...files }
}

/** Whether the plist of `profile` is on disk (no launchctl call). */
export const isInstalled = (profile, home) => existsSync(agentFiles(home, profile).plist)

export const agentState = (profile, deps) => {
  const files = agentFiles(deps.home, profile)
  const loaded = deps.launchctl(['print', target(deps, profile)]).status === 0
  return { label: agentLabel(profile), installed: existsSync(files.plist), loaded, ...files }
}
