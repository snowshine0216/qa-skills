import { mkdtempSync, mkdirSync, realpathSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { digestBytes } from '../../../evidence/codec.mjs'
import { target } from '../../review/fixtures.mjs'

export function captureFixture() {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'q4-capture-readback-'))
  const captures = join(root, 'captures'); mkdirSync(captures)
  const bytes = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a3n8AAAAASUVORK5CYII=', 'base64')
  const manifest = { schema: 'controlled-library-capture/v1', synthetic: true, target,
    image: { path: 'check.png', sha256: digestBytes(bytes), bytes: bytes.length, width: 1, height: 1 } }
  const content = JSON.stringify(manifest)
  writeFileSync(join(captures, 'check.png'), bytes)
  writeFileSync(join(captures, 'check.png.json'), content)
  return { root, captures, bytes, manifest, reference: { path: 'check.png.json', content,
    sha256: digestBytes(content), sanitized: true, target } }
}

export function manifestReference(fixture, changes) {
  const manifest = { ...fixture.manifest, ...changes }
  const content = JSON.stringify(manifest)
  writeFileSync(join(fixture.captures, fixture.reference.path), content)
  return { ...fixture.reference, content, sha256: digestBytes(content) }
}
