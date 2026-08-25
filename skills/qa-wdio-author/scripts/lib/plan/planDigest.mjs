import { createHash } from 'node:crypto'

/** Pure: sha256 of the UTF-8 bytes as given. No trim, no newline strip. */
export function planDigest(utf8Text) {
  const hex = createHash('sha256').update(utf8Text, 'utf8').digest('hex')
  return `sha256:${hex}`
}
