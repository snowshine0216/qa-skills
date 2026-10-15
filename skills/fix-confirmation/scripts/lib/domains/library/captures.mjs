import { mkdirSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { digestBytes } from '../../../../../../lib/q4-workflow/evidence/codec.mjs'
import { assertNoLinks, safeId } from '../../../../../../lib/q4-workflow/evidence/safety.mjs'
import { captureRoot, capturePath, readCaptureBytes, validateCaptureContent } from '../../../../../../lib/q4-workflow/evidence/capture-readback.mjs'
export { captureRoot } from '../../../../../../lib/q4-workflow/evidence/capture-readback.mjs'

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
      const bytes = readCaptureBytes(capturePath(root, reference.path))
      if (digestBytes(bytes) !== reference.sha256) return null
      return validateCaptureContent(bytes.toString('utf8'), root, reference.path)
    } catch { return null }
  }
}
