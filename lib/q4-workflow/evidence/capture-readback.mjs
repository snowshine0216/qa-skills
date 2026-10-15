import { closeSync, constants, fstatSync, openSync, readFileSync } from 'node:fs'
import { isAbsolute, join, resolve } from 'node:path'
import { digestBytes } from './codec.mjs'
import { assertNoLinks } from './safety.mjs'

export function captureRoot(path) {
  if (typeof path !== 'string' || !isAbsolute(path) || path.split('/').includes('..')) throw new Error('UNSAFE_ROOT')
  return assertNoLinks(resolve(path))
}

export function capturePath(root, path) {
  if (typeof path !== 'string' || !path || isAbsolute(path) || path.split('/').includes('..')) throw new Error('UNSAFE_PATH')
  return assertNoLinks(join(captureRoot(root), path))
}

export function readCaptureBytes(path) {
  const descriptor = openSync(assertNoLinks(path), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
  try {
    if (!fstatSync(descriptor).isFile()) throw new Error('INTEGRITY_FAILURE')
    return readFileSync(descriptor)
  } finally { closeSync(descriptor) }
}

export function isControlledCapture(content) {
  try { return JSON.parse(content)?.schema === 'controlled-library-capture/v1' }
  catch { return false }
}

export function validateCaptureContent(content, root, path) {
  const base = captureRoot(root)
  if (path !== undefined) capturePath(base, path)
  const manifest = JSON.parse(content)
  if (manifest?.schema !== 'controlled-library-capture/v1') throw new Error('INTEGRITY_FAILURE')
  const image = manifest.image, bytes = readCaptureBytes(capturePath(base, image?.path))
  if (bytes.length < 24 || digestBytes(bytes) !== image.sha256 || bytes.length !== image.bytes ||
    bytes.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a' ||
    bytes.readUInt32BE(16) !== image.width || bytes.readUInt32BE(20) !== image.height) throw new Error('INTEGRITY_FAILURE')
  return content
}
