import { instant } from '../daily/window.mjs'
import { readFileSync } from 'node:fs'
import { resolve, isAbsolute, relative } from 'node:path'
import { createHash } from 'node:crypto'
import { assertNoLinks, assertSafeContent } from '../../../../../lib/q4-workflow/evidence/safety.mjs'
export const reviewInstant = value => typeof value === 'string' && instant(value.replace(/([+-]\d{2})(\d{2})$/, '$1:$2'))
export const sha256 = bytes => createHash('sha256').update(bytes).digest('hex')
export function sourcePath(root, path) {
  if (typeof path !== 'string' || isAbsolute(path) || path.includes('\\') || path.split('/').includes('..')) throw new Error('UNSAFE_PATH')
  const target = resolve(root, path)
  if (!relative(resolve(root), target) || relative(resolve(root), target).startsWith('..')) throw new Error('UNSAFE_PATH')
  return assertNoLinks(target)
}
export function verifiedBytes(root, source) {
  if (!/^[a-f0-9]{64}$/.test(source.sha256)) throw new Error('HASH_REQUIRED')
  const bytes = readFileSync(sourcePath(root, source.path))
  if (sha256(bytes) !== source.sha256) throw new Error('HASH_MISMATCH')
  return bytes
}
export function readSource(root, source) {
  if (!source.path?.endsWith('.json')) throw new Error('JSON_REQUIRED')
  const data = JSON.parse(verifiedBytes(root, source).toString('utf8'))
  assertSafeContent(data)
  return data
}
export function verifyInput(root, input) {
  if (input.path?.endsWith('.json')) return readSource(root, input)
  if (!input.path?.endsWith('.md')) throw new Error('UNSUPPORTED_EVIDENCE')
  const text = verifiedBytes(root, input).toString('utf8')
  assertSafeContent(text)
  return text
}
export function assertManifest(manifest) {
  assertSafeContent(manifest)
  if (manifest?.schema !== 'qa-progress-dashboard-intake/v1' || !Array.isArray(manifest.sources)) throw new Error('INVALID_MANIFEST')
  const ids = manifest.sources.map(source => source.id)
  if (ids.some(id => typeof id !== 'string' || !id) || new Set(ids).size !== ids.length) throw new Error('DUPLICATE_SOURCE_ID')
  return manifest
}
