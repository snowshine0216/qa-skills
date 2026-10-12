import { createHash } from 'node:crypto'

export const SCHEMA = 'q4-workflow-evidence/v1'
export const digestBytes = bytes => createHash('sha256').update(bytes).digest('hex')
export function canonicalJson(value) {
  if (Array.isArray(value)) return '[' + value.map(canonicalJson).join(',') + ']'
  if (value && typeof value === 'object') {
    return '{' + Object.keys(value).sort().map(key => JSON.stringify(key) + ':' + canonicalJson(value[key])).join(',') + '}'
  }
  return JSON.stringify(value)
}
export const digestValue = value => digestBytes(canonicalJson(value))
