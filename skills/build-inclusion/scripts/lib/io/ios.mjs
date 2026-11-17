// I/O edge: read an iOS .app's commit and find the app installed on a
// simulator. Read-only: never boots, installs, or launches anything.
import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { plistValueCommand } from '../commands.mjs'
import { findDevice, IOS_BUNDLE_ID } from '../ios.mjs'

function plistValue(run, appPath, key) {
  const result = run(plistValueCommand(appPath, key))
  return result.status === 0 ? result.stdout.trim() : null
}

export function readAppInfo(appPath, run) {
  const commit = plistValue(run, appPath, 'commit_id')
  if (!commit) throw new Error(`no commit_id in ${appPath}/Info.plist`)
  return { commit, version: plistValue(run, appPath, 'CFBundleVersion') }
}

function listDevices(run) {
  const result = run({ cmd: 'xcrun', args: ['simctl', 'list', 'devices', '-j'] })
  if (result.status !== 0) throw new Error('xcrun simctl list devices failed')
  return JSON.parse(result.stdout)
}

function viaSimctl(run, udid) {
  const result = run({ cmd: 'xcrun', args: ['simctl', 'get_app_container', udid, IOS_BUNDLE_ID, 'app'] })
  return result.status === 0 ? result.stdout.trim() || null : null
}

const safeReaddir = (dir) => (existsSync(dir) ? readdirSync(dir) : [])

// A shut-down simulator cannot answer get_app_container, but its installed
// bundles are plain directories under the device's data folder.
function viaBundleDir(run, devicesRoot, udid) {
  const appsRoot = join(devicesRoot, udid, 'data', 'Containers', 'Bundle', 'Application')
  const apps = safeReaddir(appsRoot).flatMap((guid) =>
    safeReaddir(join(appsRoot, guid)).filter((n) => n.endsWith('.app')).map((n) => join(appsRoot, guid, n)))
  return apps.find((app) => plistValue(run, app, 'CFBundleIdentifier') === IOS_BUNDLE_ID) ?? null
}

export function installedAppPath(query, { run, devicesRoot }) {
  const device = findDevice(listDevices(run), query)
  if (!device) throw new Error(`no available simulator matches "${query}"`)
  const simctlPath = viaSimctl(run, device.udid)
  const path = simctlPath ?? viaBundleDir(run, devicesRoot, device.udid)
  if (!path) throw new Error(`${IOS_BUNDLE_ID} is not installed on ${device.name} (${device.udid})`)
  return { path, udid: device.udid, name: device.name, via: simctlPath ? 'simctl' : 'bundle-dir' }
}
