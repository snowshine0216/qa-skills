import { readEvents } from './eventsLogger.mjs'

const eventUnitId = (event) => event?.id ?? event?.scenario_id ?? event?.object_name

const startKind = (kind) => kind === 'object' ? 'object_start' : 'scenario_start'

/**
 * The last recorded start remains the generation owner after its terminal event. Terminal
 * closure makes a generation inactive; it does not give an older executor permission to
 * commit. With no recorded start, direct/manual commit compatibility remains unchanged.
 */
export function resolveLatestUnitStart(events, { kind, unitId }) {
  let latest
  for (const event of Array.isArray(events) ? events : []) {
    if (eventUnitId(event) === unitId && event.kind === startKind(kind)) latest = event
  }
  return latest
}

export async function assertAttemptOwnsLatestStart({ runDir, kind, unitId, attempt }) {
  const latest = resolveLatestUnitStart(await readEvents(runDir), { kind, unitId })
  if (!latest || latest.attempt === attempt) return
  const error = new Error(
    `ATTEMPT_NOT_ACTIVE: ${kind} ${unitId} attempt ${attempt} cannot commit after attempt ${latest.attempt} acquired lifecycle ownership`,
  )
  error.code = 'ATTEMPT_NOT_ACTIVE'
  throw error
}
