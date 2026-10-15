import { digestBytes } from '../evidence/codec.mjs'

export function assertSanitized(value) {
  if (!value || typeof value !== 'object') return
  if (typeof value.content === 'string') {
    if (value.sanitized !== true) throw new Error('UNSAFE_CONTENT')
    if (value.integrity !== false && value.sha256 !== digestBytes(value.content)) throw new Error('INTEGRITY_FAILURE')
  }
  Object.values(value).forEach(assertSanitized)
}
