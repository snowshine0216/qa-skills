import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { isAbsolute, join, relative, resolve } from 'node:path'
import { digestBytes } from '../../../../../../lib/q4-workflow/evidence/codec.mjs'
import { assertNoLinks, safeId } from '../../../../../../lib/q4-workflow/evidence/safety.mjs'

export function captureRoot(path) {
  if (typeof path !== 'string' || !isAbsolute(path) || path.split('/').includes('..')) throw new Error('UNSAFE_ROOT')
  return assertNoLinks(resolve(path))
}

export async function retainCapture(page, observation, { root, workId, attemptId, checkId, viewport }) {
  const directory = assertNoLinks(join(captureRoot(root), safeId(workId), safeId(attemptId)))
  mkdirSync(directory, { recursive: true })
  const path = join(directory, safeId(checkId) + '.png')
  const bytes = await page.screenshot({ type: 'png' })
  writeFileSync(assertNoLinks(path), bytes, { flag: 'wx' })
  const image = { path: relative(root, path), sha256: digestBytes(bytes), bytes: bytes.length,
    width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) }
  const manifest = { schema: 'controlled-library-capture/v1', synthetic: true, workId, attemptId, checkId,
    target: observation.target, viewport, observed: observation.observed, status: observation.status,
    image, capturedAt: new Date().toISOString(), sourceEvent: 'Real browser page observation and screenshot' }
  const content = JSON.stringify(manifest), manifestPath = path + '.json'
  writeFileSync(assertNoLinks(manifestPath), content, { flag: 'wx' })
  return { content, path: relative(root, manifestPath), sanitized: true, sha256: digestBytes(content),
    target: observation.target, image, limitations: ['Synthetic controlled fixture only'] }
}

export function createCaptureReader(root) {
  return async reference => {
    try {
      const base = captureRoot(root)
      const resolveReference = path => {
        if (typeof path !== 'string' || isAbsolute(path) || path.split('/').includes('..')) throw new Error('UNSAFE_PATH')
        return assertNoLinks(join(base, path))
      }
      const content = readFileSync(resolveReference(reference.path), 'utf8')
      if (digestBytes(content) !== reference.sha256) return null
      const manifest = JSON.parse(content), bytes = readFileSync(resolveReference(manifest.image.path))
      if (digestBytes(bytes) !== manifest.image.sha256 || bytes.length !== manifest.image.bytes ||
        bytes.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a' || bytes.readUInt32BE(16) !== manifest.image.width ||
        bytes.readUInt32BE(20) !== manifest.image.height) return null
      return content
    } catch { return null }
  }
}
