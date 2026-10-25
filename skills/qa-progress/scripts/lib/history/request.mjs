import { digestValue } from '../../../../../lib/q4-workflow/evidence/codec.mjs'
import { safeId } from '../../../../../lib/q4-workflow/evidence/safety.mjs'
import { dailyDefinitions } from '../daily/definitions.mjs'
const calendarDate = value => typeof value === 'string' && /^\d{4}-\d\d-\d\d$/.test(value) &&
  Number(value.slice(0, 4)) >= 1000 && Number.isFinite(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value
export function historyRequest(input) {
  if (!input || !calendarDate(input.from) || !calendarDate(input.until) || input.from >= input.until ||
    input.timeZone !== 'Asia/Shanghai' || input.observedAt !== undefined ||
    ![input.actor, input.principal].every(item => typeof item === 'string' && item.trim()) ||
    !Array.isArray(input.sources) || input.sources.length === 0) throw new Error('INVALID_REQUEST')
  safeId(input.captureId)
  const window = { start: new Date(`${input.from}T00:00:00+08:00`).toISOString(),
    end: new Date(`${input.until}T00:00:00+08:00`).toISOString(), bounds: '[start,end)', timeZone: input.timeZone }
  const sources = input.sources.map(source => ({ sourceId: safeId(source?.sourceId),
    ...(source.releases !== undefined ? { releases: source.releases } : {}) }))
  const definitions = sources.flatMap(source => sourceDefinitions(source, window)).map(({ queryFor, ...definition }) => definition)
  if (new Set(definitions.map(digestValue)).size !== definitions.length) throw new Error('INVALID_REQUEST')
  return { request: { captureId: input.captureId, from: input.from, until: input.until, timeZone: input.timeZone,
    actor: input.actor, principal: input.principal, sources }, window, definitions }
}

function sourceDefinitions(source, window) {
  try { return dailyDefinitions([source], window) } catch (error) {
    if (error.message !== 'UNSUPPORTED_SOURCE') throw error
    return [{ sourceId: source.sourceId, kind: source.sourceId, transport: 'unsupported', fields: [],
      query: null, parameterVersion: 'unsupported-history/v1' }]
  }
}
