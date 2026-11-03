import { candidateCategory } from './measure.mjs'
export function candidateValue(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).some(key => !['verdict','reason'].includes(key)) ||
    typeof value.verdict !== 'string' || typeof value.reason !== 'string' || candidateCategory(value) === 'invalid') {
    throw Object.assign(new Error('UNSUPPORTED_VALUE'), { code: 'UNSUPPORTED_VALUE' })
  }
  return { verdict: value.verdict, reason: value.reason }
}
export function assertCandidateWrite(record, value, action) {
  if (action !== 'correct') return
  if (record.kind === 'feature-candidate') { candidateValue(value); return }
  if (value && typeof value === 'object' && Object.hasOwn(value, 'verdict')) throw Object.assign(new Error('UNSUPPORTED_VALUE'), { code: 'UNSUPPORTED_VALUE' })
}
