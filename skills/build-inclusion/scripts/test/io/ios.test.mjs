import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readAppInfo, installedAppPath } from '../../lib/io/ios.mjs'

const LIST = JSON.stringify({
  devices: { r: [{ udid: 'U1', name: 'iPad Pro 11-inch (M5)', state: 'Shutdown', isAvailable: true }] },
})

function plistRun(values) {
  return (command) => {
    if (command.cmd !== 'plutil') return { status: 1, stdout: '', stderr: '' }
    const [, key, , plist] = command.args
    const value = values[`${plist}:${key}`]
    return value === undefined ? { status: 1, stdout: '', stderr: 'no key' } : { status: 0, stdout: `${value}\n`, stderr: '' }
  }
}

describe('readAppInfo', () => {
  it('reads commit_id and CFBundleVersion', () => {
    const run = plistRun({ '/a.app/Info.plist:commit_id': '68d1', '/a.app/Info.plist:CFBundleVersion': '11.6.1200.75394' })
    expect(readAppInfo('/a.app', run)).toEqual({ commit: '68d1', version: '11.6.1200.75394' })
  })
  it('throws when the app has no commit_id', () => {
    expect(() => readAppInfo('/a.app', plistRun({}))).toThrow(/no commit_id in \/a.app\/Info.plist/)
  })
})

describe('installedAppPath', () => {
  it('uses simctl get_app_container on a booted device', () => {
    const run = (command) => {
      if (command.args.includes('list')) return { status: 0, stdout: LIST, stderr: '' }
      return { status: 0, stdout: '/sim/App.app\n', stderr: '' }
    }
    expect(installedAppPath('U1', { run, devicesRoot: '/none' })).toEqual({ path: '/sim/App.app', udid: 'U1', name: 'iPad Pro 11-inch (M5)', via: 'simctl' })
  })
  it('falls back to the device bundle directory when the simulator is shut down', () => {
    const root = mkdtempSync(join(tmpdir(), 'bi-ios-'))
    const appDir = join(root, 'U1', 'data', 'Containers', 'Bundle', 'Application', 'GUID', 'MicroStrategy.app')
    mkdirSync(appDir, { recursive: true })
    const other = join(root, 'U1', 'data', 'Containers', 'Bundle', 'Application', 'G2', 'Other.app')
    mkdirSync(other, { recursive: true })
    const plists = plistRun({ [`${appDir}/Info.plist:CFBundleIdentifier`]: 'com.microstrategy.ipad', [`${other}/Info.plist:CFBundleIdentifier`]: 'x.y' })
    const run = (command) => {
      if (command.cmd === 'xcrun' && command.args.includes('list')) return { status: 0, stdout: LIST, stderr: '' }
      if (command.cmd === 'xcrun') return { status: 149, stdout: '', stderr: 'Unable to lookup in current state: Shutdown' }
      return plists(command)
    }
    expect(installedAppPath('iPad Pro 11-inch (M5)', { run, devicesRoot: root })).toEqual({
      path: appDir, udid: 'U1', name: 'iPad Pro 11-inch (M5)', via: 'bundle-dir',
    })
  })
  it('throws when the device is unknown or the app is not installed', () => {
    const run = (command) => (command.args.includes('list')
      ? { status: 0, stdout: LIST, stderr: '' }
      : { status: 149, stdout: '', stderr: 'Shutdown' })
    expect(() => installedAppPath('nope', { run, devicesRoot: '/none' })).toThrow(/no available simulator matches "nope"/)
    expect(() => installedAppPath('U1', { run, devicesRoot: '/none' })).toThrow(/com.microstrategy.ipad is not installed/)
  })
})
