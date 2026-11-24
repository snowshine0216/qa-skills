// The Releases panel's writes (SPEC-feature-delivery §3.1). I/O on one request:
//   POST /api/delivery/releases { action: 'add' | 'remove', release }
//   POST /api/delivery/sync { release }
// Both take the refresh/answer guard (writeRefusal). An add is checked against Jira (≥ 1 population
// feature) before its line is stored, then synced at once; the sync, like Refresh, runs the collect and
// waits for it, sharing its single-flight lock (409 COLLECT_RUNNING). A remove keeps the release's rows.
import { byNewestRelease, isReleaseName } from '../delivery/releases.mjs'
import { CHANGE_STATUS, featureCheckRefusal, releaseChangeLine, validateReleaseChange } from '../delivery/releaseChange.mjs'
import { appendReleaseChange } from '../ledger/deliveryReleasesFile.mjs'
import { loadDeliveryInputs } from '../readers/delivery/inputsRead.mjs'
import { writeRefusal } from './access.mjs'
import { readJson, send } from './http.mjs'

const sorted = (list) => [...list].sort(byNewestRelease)
export const trackedNow = (paths) => loadDeliveryInputs({ dataDir: paths.dir }).tracked

// A collect result → its HTTP status (the same rule as /api/refresh).
export const syncStatus = (result) => {
  if (result.error === 'COLLECT_RUNNING') return 409
  return result.exitCode === 0 ? 200 : 500
}

// method, guard, JSON body → the body, or null once a refusal was sent (the sample POST's too).
export const guardedBody = async (req, res, port, code) => {
  if (req.method !== 'POST') { send(res, 405, { error: 'METHOD_NOT_ALLOWED' }); return null }
  const refused = writeRefusal(req, port, code)
  if (refused) { send(res, refused.status, { error: refused.error }); return null }
  const body = await readJson(req)
  if (body === null) send(res, 400, { error: 'INVALID_JSON' })
  return body
}

const CHECK_STATUS = Object.freeze({ NO_FEATURES: 422, CONFIG_INVALID: 500, JIRA_UNREACHABLE: 502 })

// S3: the Jira check is slow, so a second add of the same release may have been stored meanwhile; the
// tracked list is read again right before the line is appended (no await in between).
const addRelease = async (res, { paths, release, releaseCheck, deliverySync, now }) => {
  const refusal = featureCheckRefusal(await releaseCheck(release), release)
  if (refusal) return send(res, CHECK_STATUS[refusal.error], refusal)
  if (trackedNow(paths).includes(release)) return send(res, CHANGE_STATUS.ALREADY_TRACKED, { error: 'ALREADY_TRACKED' })
  appendReleaseChange(paths.dir, releaseChangeLine({ action: 'add', release }, now()))
  const sync = await deliverySync(release)
  return send(res, 200, { added: release, releases: sorted(trackedNow(paths)), sync })
}

export const handleDeliveryReleases = async (req, res, { paths, port, releaseCheck, deliverySync, now }) => {
  const body = await guardedBody(req, res, port, 'FORBIDDEN_DELIVERY_RELEASES')
  if (body === null) return null
  const checked = validateReleaseChange(body, trackedNow(paths))
  if (!checked.ok) return send(res, CHANGE_STATUS[checked.error], { error: checked.error })
  if (body.action === 'add') return addRelease(res, { paths, release: body.release, releaseCheck, deliverySync, now })
  appendReleaseChange(paths.dir, releaseChangeLine(body, now()))
  return send(res, 200, { removed: body.release, releases: sorted(trackedNow(paths)) })
}

export const handleDeliverySync = async (req, res, { paths, port, deliverySync }) => {
  const body = await guardedBody(req, res, port, 'FORBIDDEN_DELIVERY_SYNC')
  if (body === null) return null
  if (!isReleaseName(body?.release)) return send(res, 400, { error: 'BAD_RELEASE' })
  if (!trackedNow(paths).includes(body.release)) return send(res, 404, { error: 'UNTRACKED_RELEASE', release: body.release })
  const result = await deliverySync(body.release)
  return send(res, syncStatus(result), result)
}
