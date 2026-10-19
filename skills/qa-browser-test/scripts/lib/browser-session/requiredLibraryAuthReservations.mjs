import { readEvents } from '../unit-commit/eventsLogger.mjs'
import { join } from 'node:path'
import { readJson } from '../../../../../lib/json-io.mjs'
import { assertRequiredLibraryAuthentication, librarySetupBlocked } from '../environment/libraryExecutionPolicy.mjs'

// Active sessions must not be logged out during a staggered replacement launch.
// Reuse only the exact previously authenticated identity bound to its active reservation.
export async function reservedRequiredAuthentication(runDir, reservations = []) {
  if (reservations.length === 0) return []
  const previous = await readJson(join(runDir, 'lane_auth.json'), null)
  assertRequiredLibraryAuthentication(previous)
  return reservations.map((reservation) => {
    const entry = previous.lanes.find((row) => row.lane === reservation.lane)
    if (!entry || entry.user !== reservation.username) {
      throw librarySetupBlocked({ code: 'REQUIRED_LIBRARY_ACTIVE_ACCOUNT', detail: 'active lane reservation differs from authenticated identity' })
    }
    return entry
  })
}

export function activeRequiredLibraryStarts(events) {
  const active = new Map()
  for (const event of events) {
    const id = event.id ?? event.scenario_id
    if (event.kind === 'scenario_start') active.set(id, event)
    if (['scenario_end', 'scenario_attempt_stalled'].includes(event.kind)
      && active.get(id)?.attempt === event.attempt) active.delete(id)
  }
  return [...active.values()]
}

export async function readRequiredLibraryReservations(runDir) {
  const active = activeRequiredLibraryStarts(await readEvents(runDir))
  if (active.length === 0) return []
  const auth = await readJson(join(runDir, 'lane_auth.json'), null)
  assertRequiredLibraryAuthentication(auth)
  const dispatches = await readJson(join(runDir, 'dispatch', 'stage_pool_requests.json'), [])
  const batch = await readJson(join(runDir, 'batches', 'prepared_batch.json'), null)
  return active.map((event) => {
    const id = event.id ?? event.scenario_id
    const record = dispatches.find((row) => row.unit_id === id && row.generation === event.attempt)
    const prepared = batch?.requests?.find((row) => row.unit_id === id && row.generation === event.attempt)
    const session = record?.session ?? record?.lane_session ?? prepared?.lane
    const lane = auth.lanes.find((row) => row.session === session)
    if (!session || !lane) throw librarySetupBlocked({ code: 'REQUIRED_LIBRARY_ACTIVE_ACCOUNT',
      detail: 'active scenario lacks an authenticated lane reservation' })
    return { lane: lane.lane, unit_id: id, username: lane.user }
  })
}
