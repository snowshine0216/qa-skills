// Operation input contracts. Invalid identity or time fails before any read or write.
const isInstant = value => typeof value === 'string' && /T.*(?:Z|[+-]\d\d:\d\d)$/.test(value) && Number.isFinite(Date.parse(value))
const isText = value => typeof value === 'string' && value.trim() !== ''

export function assertCollectRequest(input) {
  if (!isInstant(input?.now) || !isInstant(input.periodStart) || !isText(input.actor) || !isText(input.principal)) {
    throw new Error('INVALID_REQUEST')
  }
  if (input.overlapCursor !== undefined && input.overlapCursor !== null && !isInstant(input.overlapCursor)) {
    throw new Error('INVALID_REQUEST')
  }
}

export function assertStatusRequest(input) {
  if (!isInstant(input?.asOf)) throw new Error('INVALID_REQUEST')
}

export function assertBackfillRequest(input) {
  if (!isInstant(input?.now) || !isText(input.actor) || !Array.isArray(input.records)) throw new Error('INVALID_REQUEST')
}
