import { mkdirSync, existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { resolveEvidenceRoot, assertNoLinks, assertSafeContent } from '../../../../../lib/q4-workflow/evidence/safety.mjs'
import { resolveAuthoritativeOutputPath } from '../../../../../lib/output.mjs'
import { digestBytes, canonicalJson } from '../../../../../lib/q4-workflow/evidence/codec.mjs'
import { publishAtomic, withStoreLockAsync } from '../../../../../lib/q4-workflow/evidence/atomic.mjs'
export function json(path) {
  try { return JSON.parse(readFileSync(assertNoLinks(path), 'utf8')) } catch { throw new Error('INTEGRITY_FAILURE') }
}
export function historyRoot(options) {
  if (options.fixtureRoot && options.mainRoot) throw new Error('INVALID_OPTIONS')
  if (options.fixtureRoot) return resolveEvidenceRoot(options)
  const storeRoot = resolveEvidenceRoot(options)
  const main = join(storeRoot, '../../../../..')
  return resolveAuthoritativeOutputPath(main, 'qa-progress', 'history')
}
export function save(path, value) {
  assertSafeContent(value)
  mkdirSync(assertNoLinks(join(path, '..')), { recursive: true })
  return publishAtomic(path, canonicalJson(value) + '\n')
}
export function immutable(path, value) {
  const bytes = canonicalJson(value) + '\n'
  if (existsSync(path)) {
    if (digestBytes(readFileSync(assertNoLinks(path))) !== digestBytes(bytes)) throw new Error('SOURCE_CONFLICT')
    return digestBytes(bytes)
  }
  return save(path, value)
}
export async function locked(root, action) {
  mkdirSync(assertNoLinks(root), { recursive: true })
  return withStoreLockAsync(root, action)
}
