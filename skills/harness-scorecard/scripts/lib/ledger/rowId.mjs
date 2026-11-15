// Stable row ids: `${lane}:${part}:${part}…`. Parts are trimmed; `%` and `:` inside a part are
// percent-escaped so two different key tuples can never produce the same id.
import { LANES } from './schema.mjs'

const escapePart = (part) => part.replaceAll('%', '%25').replaceAll(':', '%3A')

const normalizePart = (part) => {
  const text = part === null || part === undefined ? '' : String(part).trim()
  if (text === '') throw new Error('EMPTY_KEY_PART')
  return escapePart(text)
}

export const rowId = (lane, ...parts) => {
  if (!LANES.includes(lane)) throw new Error('UNKNOWN_LANE')
  if (parts.length === 0) throw new Error('NO_KEY_PARTS')
  return [lane, ...parts.map(normalizePart)].join(':')
}
