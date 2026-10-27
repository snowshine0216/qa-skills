import { isAbsolute } from 'node:path'
import { digestValue } from '../../../../../lib/q4-workflow/evidence/codec.mjs'
import { safeId } from '../../../../../lib/q4-workflow/evidence/safety.mjs'
import { newYorkLowerBound, newYorkWallTime } from '../core/ny-time.mjs'
const SELECTOR = 'project IN (BCFR, BCED, BCDA, BCVE, BCIN) AND issuetype = Defect AND cf[10355] IS NOT EMPTY AND statusCategory = Done AND resolution NOT IN ("Will Not Fix", Duplicate, "Not Reproducible")'
const calendar = value => typeof value === 'string' && /^\d{4}-\d\d-\d\d$/.test(value) &&
  Number(value.slice(0, 4)) >= 1000 && Number.isFinite(Date.parse(`${value}T00:00:00Z`)) &&
  new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value
export function relativePath(value) {
  if (typeof value !== 'string' || !value || isAbsolute(value) || value.includes('\\') ||
    value.split('/').some(part => ['..', '.', ''].includes(part))) throw new Error('UNSAFE_PATH')
  return value
}
function reference(value) {
  if (!value || Object.keys(value).some(key => !['path', 'sha256'].includes(key)) || !/^[a-f0-9]{64}$/.test(value.sha256)) throw new Error('INVALID_REFERENCE')
  const path = relativePath(value.path)
  if (!path.endsWith('.json')) throw new Error('JSON_REQUIRED')
  return { path, sha256: value.sha256 }
}
export function candidateRequest(input) {
  if (!input || Object.keys(input).some(key => !['captureId', 'from', 'until', 'priorSnapshot', 'intakeManifest'].includes(key))) throw new Error('INVALID_REQUEST')
  safeId(input.captureId)
  const bounded = input.from !== undefined || input.until !== undefined
  if (bounded && (!calendar(input.from) || !calendar(input.until) || input.from >= input.until)) throw new Error('INVALID_DATE_RANGE')
  const window = bounded ? { start: new Date(`${input.from}T00:00:00+08:00`).toISOString(),
    end: new Date(`${input.until}T00:00:00+08:00`).toISOString(), timeZone: 'Asia/Shanghai', bounds: '[start,end)' } : null
  const query = SELECTOR + (window ? ` AND resolved >= "${newYorkLowerBound(window.start)}" AND resolved < "${newYorkWallTime(window.end)}"` : '') + ' ORDER BY id ASC'
  const request = { captureId: input.captureId, ...(bounded ? { from: input.from, until: input.until } : {}),
    ...(input.priorSnapshot ? { priorSnapshot: reference(input.priorSnapshot) } : {}),
    ...(input.intakeManifest ? { intakeManifest: reference(input.intakeManifest) } : {}) }
  const definition = { sourceId: 'rca-candidates', query, fields: ['summary', 'created', 'resolutiondate', 'status', 'resolution'],
    parameterVersion: 'rca-candidates/v1', pageSize: 100 }
  return { request, window, definition: { ...definition, queryFingerprint: digestValue({ query, version: definition.parameterVersion, window }) } }
}
