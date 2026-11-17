import { describe, it, expect } from 'vitest'
import { findDevice, latestFetchedAppPath, IOS_BUNDLE_ID } from '../lib/ios.mjs'

const LIST = {
  devices: {
    'com.apple.CoreSimulator.SimRuntime.iOS-26-0': [
      { udid: 'OLD', name: 'iPhone 18 Pro', state: 'Shutdown', isAvailable: true },
    ],
    'com.apple.CoreSimulator.SimRuntime.iOS-27-0': [
      { udid: 'NEW', name: 'iPhone 18 Pro', state: 'Booted', isAvailable: true },
      { udid: 'IPAD', name: 'iPad Pro 11-inch (M5)', state: 'Shutdown', isAvailable: true },
      { udid: 'GONE', name: 'iPad mini', state: 'Shutdown', isAvailable: false },
    ],
  },
}

describe('findDevice', () => {
  it('matches a UDID exactly', () => {
    expect(findDevice(LIST, 'OLD')).toEqual({ udid: 'OLD', name: 'iPhone 18 Pro', state: 'Shutdown' })
  })
  it('prefers a booted device when a name matches several', () => {
    expect(findDevice(LIST, 'iPhone 18 Pro').udid).toBe('NEW')
  })
  it('finds a shutdown device by name', () => {
    expect(findDevice(LIST, 'iPad Pro 11-inch (M5)')).toEqual({ udid: 'IPAD', name: 'iPad Pro 11-inch (M5)', state: 'Shutdown' })
  })
  it('skips unavailable devices and returns null when nothing matches', () => {
    expect(findDevice(LIST, 'iPad mini')).toBeNull()
    expect(findDevice({}, 'x')).toBeNull()
  })
})

describe('latestFetchedAppPath', () => {
  it('points at the mobile-app latest build for the branch', () => {
    expect(latestFetchedAppPath('/root', 'm2021')).toBe(
      '/root/output/mobile-builds/ios/m2021/latest/extract/Release-iphonesimulator/MicroStrategy.app',
    )
  })
  it('names the Library bundle id', () => {
    expect(IOS_BUNDLE_ID).toBe('com.microstrategy.ipad')
  })
})
