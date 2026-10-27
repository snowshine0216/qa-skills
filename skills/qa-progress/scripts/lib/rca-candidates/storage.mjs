import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { resolveMainRepoRoot } from '../../../../../lib/run-trace/paths.mjs'
import { resolveAuthoritativeOutputPath } from '../../../../../lib/output.mjs'
import { assertNoLinks, assertSafeContent, resolveEvidenceRoot } from '../../../../../lib/q4-workflow/evidence/safety.mjs'
import { canonicalJson, digestBytes } from '../../../../../lib/q4-workflow/evidence/codec.mjs'
import { relativePath } from './request.mjs'
export function candidateRoot(options) {
  if (options.fixtureRoot && options.mainRoot) throw new Error('INVALID_OPTIONS')
  if (options.fixtureRoot) {
    if (!isAbsolute(options.fixtureRoot) || options.fixtureRoot.split('/').includes('..')) throw new Error('UNSAFE_ROOT')
    return assertNoLinks(options.fixtureRoot)
  }
  const root = options.mainRoot ?? resolveMainRepoRoot()
  resolveEvidenceRoot({ mainRoot: root })
  return root
}
export const captureDirectory = (root, id) => assertNoLinks(resolveAuthoritativeOutputPath(root, 'qa-progress', 'rca-candidates', 'runs', id))
export const relativeTo = (root, path) => relative(root, path).split('\\').join('/')
export function confinedPath(root, path) {
  relativePath(path)
  return assertNoLinks(resolve(root, path))
}
export function readJson(path) {
  try { return JSON.parse(readFileSync(assertNoLinks(path), 'utf8')) } catch { throw new Error('INVALID_JSON') }
}
export function verifiedJson(root, reference) {
  if (!/^[a-f0-9]{64}$/.test(reference?.sha256 ?? '') || !reference.path?.endsWith('.json')) throw new Error('INVALID_REFERENCE')
  const bytes = readFileSync(confinedPath(root, reference.path))
  if (digestBytes(bytes) !== reference.sha256) throw new Error('HASH_MISMATCH')
  const data = JSON.parse(bytes.toString('utf8'))
  assertSafeContent(data)
  return data
}
export function immutableJson(root, path, value) {
  assertSafeContent(value)
  const target = confinedPath(root, path), bytes = canonicalJson(value) + '\n'
  mkdirSync(assertNoLinks(dirname(target)), { recursive: true })
  if (existsSync(target)) {
    if (digestBytes(readFileSync(target)) !== digestBytes(bytes)) throw new Error('IMMUTABLE_CONFLICT')
  } else writeFileSync(target, bytes, { flag: 'wx', mode: 0o600 })
  return { path, sha256: digestBytes(bytes) }
}
export const capturePaths = (root, directory) => ({ capturePath: relativeTo(root, directory),
  requestPath: relativeTo(root, join(directory, 'context', 'request.json')),
  snapshotPath: relativeTo(root, join(directory, 'source', 'snapshot.json')),
  receiptPath: relativeTo(root, join(directory, 'receipt.json')) })
