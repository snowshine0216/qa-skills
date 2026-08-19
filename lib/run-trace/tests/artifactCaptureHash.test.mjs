import { afterEach, describe, expect, it } from 'vitest'
import { constants, closeSync, mkdirSync, mkdtempSync, openSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { sha256OfFile } from '../artifactCaptureHash.mjs'

const roots = []
afterEach(() => roots.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true })))

function isReadableCharDevice(path) {
  try {
    if (!statSync(path).isCharacterDevice()) return false
    const fd = openSync(path, constants.O_RDONLY)
    closeSync(fd)
    return true
  } catch {
    return false
  }
}

const hashBeyondAdvertisedSize = isReadableCharDevice('/dev/zero') ? it : it.skip

describe('sha256OfFile', () => {
  it('returns null for a directory instead of rejecting', async () => {
    const root = mkdtempSync(join(tmpdir(), 'artifact-hash-'))
    roots.push(root)
    const dir = join(root, 'not-a-file')
    mkdirSync(dir)
    await expect(sha256OfFile({ path: dir, bytes: 10 })).resolves.toBe(null)
  })

  hashBeyondAdvertisedSize('does not read past 8 MiB even when advertised size is small', async () => {
    await expect(sha256OfFile({ path: '/dev/zero', bytes: 20 })).resolves.toBeNull()
  }, 15_000)
})
