import { meaningful, actualInstant } from '../review/contract.mjs'
import { safeId } from '../evidence/safety.mjs'

export function requireValue(condition) {
  if (!condition) throw new Error('INVALID_GOAL_EVIDENCE')
}
export function object(value) {
  requireValue(value !== null && typeof value === 'object' && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype)
}
export function texts(values) {
  requireValue(Array.isArray(values) && values.every(meaningful))
}
export function fact(value, predicate = item => item !== null) {
  object(value)
  requireValue(['known', 'unknown', 'not-applicable'].includes(value.state) && meaningful(value.provenance))
  if (value.state === 'known') requireValue(Object.hasOwn(value, 'value') && predicate(value.value))
  else requireValue(meaningful(value.reason) && !Object.hasOwn(value, 'value'))
}
export function refs(values, sources, { nonempty = true } = {}) {
  texts(values)
  requireValue((!nonempty || values.length > 0) && values.every(id => sources.some(source => source.sourceId === id)))
}
export function unique(values, key = 'id', validateIdentity = safeId) {
  requireValue(Array.isArray(values))
  values.forEach(value => { object(value); validateIdentity(value[key]) })
  requireValue(new Set(values.map(value => value[key])).size === values.length)
}
export { meaningful, actualInstant, safeId }

export function sourcedValue(value, predicate) {
  if (typeof value === 'string') requireValue(predicate(value))
  else fact(value, predicate)
}
