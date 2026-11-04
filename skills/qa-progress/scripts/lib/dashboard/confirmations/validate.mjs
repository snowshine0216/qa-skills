import { isLosslessTextIdentity } from '../record-identity.mjs'
import { validAnswer } from '../pr-measures/source-reader.mjs'

// M4: the same answer shape the ledger accepts (source-reader.mjs validAnswer), and nothing else.
const KEYS = ['kind', 'humanAssisted', 'tcsFixedCount', 'tcsNotFixedCount']
const fail = code => { throw Object.assign(new Error(code), { code }) }

export function text(value, code) {
  if (typeof value !== 'string' || !value.trim() || !isLosslessTextIdentity(value)) fail(code)
  return value
}
export function prNumber(value) {
  if (!Number.isSafeInteger(value) || value <= 0) fail('INVALID_PR_NUMBER')
  return value
}
export function factsDigest(value) {
  if (typeof value !== 'string' || !/^[0-9a-f]{64}$/.test(value)) fail('INVALID_FACTS_DIGEST')
  return value
}
export function answerValue(value) {
  const plain = value && typeof value === 'object' && !Array.isArray(value)
  if (!plain || Object.keys(value).some(key => !KEYS.includes(key)) || !validAnswer(value)) fail('INVALID_PR_ANSWER')
  return Object.fromEntries(KEYS.map(key => [key, value[key]]))
}
export function revision(value) {
  if (!Number.isSafeInteger(value) || value < 0) fail('INVALID_EXPECTED_REVISION')
  return value
}
