// Evidence file viewer (SPEC-data-accuracy §4.7): serves only what the evidence panel links to,
// under output/qa-test-run/ and output/qa-test-plan/: `.md` files, session receipts
// (`…/receipts/session-*.json`), the plan's frozen draft (`qa-test-plan/<KEY>/draft.frozen.json`)
// and images. Other run artifacts (step JSON, postman collections) can hold auth tokens and are
// never served; no dotfile or dot-folder is. checkEvidencePath is the pure lexical check;
// readEvidenceFile is the I/O boundary that re-checks the real path (symlinks resolved) against
// the real root. The root itself may be a symlink out of output/ (a relocated output folder): it is
// served, and containment is measured against its real path.
import { constants } from 'node:fs'
import { lstat, open, realpath } from 'node:fs/promises'
import { join, posix, sep } from 'node:path'

const ROOTS = new Set(['qa-test-run', 'qa-test-plan'])
const TEXT_TYPE = 'text/plain; charset=utf-8'
const TYPES = Object.freeze({
  '.md': TEXT_TYPE, '.json': TEXT_TYPE,
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
})
// The only JSON files the panel links to (exact lowercase `.json`).
const ALLOWED_JSON = Object.freeze([
  /^qa-test-(?:run|plan)\/(?:[^/]+\/)*receipts\/session-[^/]+\.json$/,
  /^qa-test-plan\/[A-Z][A-Z0-9_]*-\d+\/draft\.frozen\.json$/,
])
const jsonAllowed = (relPath) => ALLOWED_JSON.some((re) => re.test(relPath))
const MAX_PATH_CHARS = 512
const TEXT_CAP_BYTES = 2 * 1024 * 1024
const IMAGE_CAP_BYTES = 10 * 1024 * 1024
// O_NOFOLLOW refuses a last-component symlink swapped in after realpath; O_NONBLOCK keeps a FIFO
// from hanging the open (it is then refused as not a regular file).
const OPEN_FLAGS = constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0)

const fail = (status, code) => ({ ok: false, status, code })
const extOf = (relPath) => posix.extname(relPath).toLowerCase()
const typeOf = (relPath) => (Object.hasOwn(TYPES, extOf(relPath)) ? TYPES[extOf(relPath)] : null)
const capOf = (contentType) => (contentType === TEXT_TYPE ? TEXT_CAP_BYTES : IMAGE_CAP_BYTES)

const CONTROL_CHAR = /[\u0000-\u001f\u007f]/
const ENCODED = /%[0-9a-f]{2}/i // anything still percent-encoded after the route's single decode
const DRIVE = /^[a-z]:/i

const segmentFailure = (segments) => {
  if (segments.includes('..')) return fail(403, 'TRAVERSAL')
  if (segments.includes('.')) return fail(403, 'DOT_SEGMENT')
  if (segments.includes('')) return fail(400, 'EMPTY_SEGMENT')
  if (segments.some((s) => s.startsWith('.'))) return fail(403, 'DOT_FILE')
  if (!ROOTS.has(segments[0]) || segments.length < 2) return fail(403, 'OUTSIDE_ROOTS')
  return null
}

const lexicalFailure = (relPath) => {
  if (typeof relPath !== 'string' || relPath === '') return fail(400, 'EMPTY_PATH')
  if (relPath.length > MAX_PATH_CHARS) return fail(400, 'PATH_TOO_LONG')
  if (CONTROL_CHAR.test(relPath)) return fail(403, 'CONTROL_CHAR')
  if (relPath.includes('\\')) return fail(403, 'BACKSLASH')
  if (relPath.startsWith('/') || DRIVE.test(relPath)) return fail(403, 'ABSOLUTE_PATH')
  if (ENCODED.test(relPath)) return fail(403, 'ENCODED_PATH')
  return null
}

// relPath has already been decoded once (by URLSearchParams); it is never decoded again here.
export const checkEvidencePath = (relPath) => {
  const failure = lexicalFailure(relPath) ?? segmentFailure(relPath.split('/'))
  if (failure) return failure
  if (!typeOf(relPath)) return fail(403, 'EXTENSION_NOT_ALLOWED')
  if (extOf(relPath) === '.json' && !jsonAllowed(relPath)) return fail(403, 'FILE_NOT_ALLOWED')
  return { ok: true, root: relPath.split('/')[0], rel: relPath }
}

const MISSING = new Set(['ENOENT', 'ENOTDIR'])
const ioFailure = (error) => (MISSING.has(error.code) ? fail(404, 'NOT_FOUND') : fail(403, 'FORBIDDEN'))
const result = ({ status, code }) => ({ status, code })

const realPaths = async (outputDir, check) => {
  try {
    const rootReal = await realpath(join(outputDir, check.root))
    const fileReal = await realpath(join(outputDir, ...check.rel.split('/')))
    return { rootReal, fileReal }
  } catch (error) {
    return { failure: ioFailure(error) }
  }
}

// Reads at most `cap` bytes from an already-open regular file; the size comes from fstat, so a
// file that grows between the check and the read is still capped.
const readCapped = async (fileReal, cap) => {
  const handle = await open(fileReal, OPEN_FLAGS)
  try {
    const stats = await handle.stat()
    if (!stats.isFile()) return { failure: fail(403, 'NOT_A_FILE') }
    if (stats.size > cap) return { failure: fail(413, 'TOO_LARGE') }
    const buffer = Buffer.alloc(stats.size)
    const { bytesRead } = await handle.read(buffer, 0, stats.size, 0)
    return { body: buffer.subarray(0, bytesRead) }
  } finally {
    await handle.close()
  }
}

const readInside = async (fileReal, contentType) => {
  try {
    if (!(await lstat(fileReal)).isFile()) return result(fail(403, 'NOT_A_FILE'))
    const { failure, body } = await readCapped(fileReal, capOf(contentType))
    return failure ? result(failure) : { status: 200, contentType, body }
  } catch (error) {
    return result(ioFailure(error))
  }
}

// → { status: 200, contentType, body: Buffer } | { status: 4xx, code }
export const readEvidenceFile = async ({ outputDir, relPath }) => {
  const check = checkEvidencePath(relPath)
  if (!check.ok) return result(check)
  const { failure, rootReal, fileReal } = await realPaths(outputDir, check)
  if (failure) return result(failure)
  if (!fileReal.startsWith(rootReal + sep)) return result(fail(403, 'OUTSIDE_ROOTS'))
  return readInside(fileReal, typeOf(check.rel))
}
