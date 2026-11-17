// Build the current target (from CLI options) and the latest-build target.
import { readSlot } from './slot.mjs'
import { containerTarget, envTarget, noImageTarget, failedTarget } from './targets.mjs'

const message = (error) => String(error?.message ?? error)

function currentIos(opts, deps) {
  if (opts.iosApp) return { path: opts.iosApp, source: '--ios-app' }
  if (!opts.iosDevice) return null
  try {
    const app = deps.installedApp(opts.iosDevice)
    return { path: app.path, source: `simulator ${app.name} (${app.udid}) via ${app.via}`, device: opts.iosDevice }
  } catch (error) {
    return { error: message(error), device: opts.iosDevice }
  }
}

function slotTarget(slot, ios, deps, branch) {
  const label = `env ${slot.name}`
  const extra = { ios, slot: slot.name, libraryUrl: slot.libraryUrl, proxy: slot.proxy }
  try {
    const { images, walkStart, source } = deps.readSlotImages(slot)
    return envTarget({ label, images, walkStart, extra: { ...extra, imagesSource: source } }, { devops: deps.devops, branch })
  } catch (error) {
    return failedTarget(label, message(error), extra)
  }
}

// -> { target } | { error } (a config error, exit 1).
export function buildCurrentTarget(opts, deps) {
  const ios = currentIos(opts, deps)
  if (opts.container) return { target: containerTarget(opts.container, deps.devops, { ios }) }
  if (!opts.env) return { target: noImageTarget({ ios, ...(ios ? { label: 'iOS app' } : {}) }) }
  const { slot, error } = readSlot(deps.config, opts.env)
  if (error) return { error }
  return { target: slotTarget(slot, ios, deps, opts.branch) }
}

function latestIos(branch, deps) {
  const path = deps.latestAppPath(branch)
  if (path) return { path, source: 'latest fetched build' }
  return { missing: `no fetched iOS build for ${branch}; run bash skills/mobile-app/scripts/run.sh ios-fetch --branch ${branch}` }
}

export async function buildLatestTarget(opts, deps) {
  const ios = latestIos(opts.branch, deps)
  try {
    const latest = await deps.devops.latest(opts.branch)
    return containerTarget(latest.latest_container_version, deps.devops, { ios })
  } catch (error) {
    return failedTarget(`latest ${opts.branch} container`, message(error), { ios })
  }
}
