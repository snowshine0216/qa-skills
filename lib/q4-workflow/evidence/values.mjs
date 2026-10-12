// Pure v1 JSON value gate; an absent fact is explicit null/unknown, never a
// non-finite number or an implicitly discarded JavaScript value.
export function assertJsonValue(value) {
  if (value === null || ['string', 'boolean'].includes(typeof value)) return
  if (typeof value === 'number' && Number.isFinite(value)) return
  if (Array.isArray(value)) { value.forEach(assertJsonValue); return }
  if (value && Object.getPrototypeOf(value) === Object.prototype) {
    Object.values(value).forEach(assertJsonValue)
    return
  }
  throw new Error('INVALID_CONTRACT')
}
