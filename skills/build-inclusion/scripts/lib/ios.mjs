// Pure: iOS simulator lookup and fetched-build paths.
import { join } from 'node:path'

export const IOS_BUNDLE_ID = 'com.microstrategy.ipad'
const APP_REL = 'extract/Release-iphonesimulator/MicroStrategy.app'

const allDevices = (listJson) => Object.values(listJson?.devices ?? {}).flat()

export function findDevice(listJson, query) {
  const available = allDevices(listJson).filter((d) => d.isAvailable !== false)
  const byUdid = available.find((d) => d.udid === query)
  const byName = available.filter((d) => d.name === query)
  const hit = byUdid ?? byName.find((d) => d.state === 'Booted') ?? byName[0]
  return hit ? { udid: hit.udid, name: hit.name, state: hit.state } : null
}

// mobile-app `ios-fetch` keeps the newest build at ios/<branch>/latest.
export function latestFetchedAppPath(mainRoot, branch) {
  return join(mainRoot, 'output', 'mobile-builds', 'ios', branch, 'latest', APP_REL)
}
