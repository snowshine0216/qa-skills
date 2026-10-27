import { isLosslessTextIdentity } from './record-identity.mjs'

function codedError(code) {
  return Object.assign(new Error(code), { code })
}

export function losslessReason(value) {
  if (typeof value !== 'string' || !value.trim()) throw codedError('REASON_REQUIRED')
  const trimmed = value.trim()
  if (!isLosslessTextIdentity(trimmed)) throw codedError('INVALID_REASON')
  return trimmed
}
