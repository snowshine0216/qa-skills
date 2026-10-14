import { expect, test } from 'vitest'
import { mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createEvidenceReader } from '../../review/integrity.mjs'
import { createCaptureReader } from '../../../../skills/fix-confirmation/scripts/lib/domains/library/captures.mjs'
import { digestBytes } from '../../evidence/codec.mjs'
import { captureFixture, manifestReference } from './fixtures/captures.mjs'

test.each(['path', 'content', 'path-only'])('default reader verifies governed %s references and retains the original receipt shape', async form => {
  const f = captureFixture()
  try {
    const reference = form === 'content' ? { ...f.reference, path: undefined } :
      form === 'path-only' ? { ...f.reference, content: undefined } : f.reference
    expect(await createEvidenceReader({ root: f.captures })(reference)).toEqual({ status: 'verified', sha256: reference.sha256 })
  } finally { rmSync(f.root, { recursive: true, force: true }) }
})

test.each(['path', 'content'])('deleted linked PNG invalidates default %s readback', async form => {
  const f = captureFixture()
  try {
    rmSync(join(f.captures, 'check.png'))
    const reference = form === 'content' ? { ...f.reference, path: undefined } : f.reference
    expect((await createEvidenceReader({ root: f.captures })(reference)).status).not.toBe('verified')
  } finally { rmSync(f.root, { recursive: true, force: true }) }
})

test.each(['hash', 'bytes', 'signature', 'width', 'height', 'short'])('governed image %s damage cannot be verified by either reader', async damage => {
  const f = captureFixture()
  try {
    const bytes = Buffer.from(f.bytes)
    if (damage === 'hash' || damage === 'signature') bytes[0] = 0
    if (damage === 'short') writeFileSync(join(f.captures, 'check.png'), bytes.subarray(0, 8))
    else writeFileSync(join(f.captures, 'check.png'), bytes)
    const image = { ...f.manifest.image, ...(damage === 'signature' ? { sha256: digestBytes(bytes) } : {}),
      ...(damage === 'short' ? { sha256: digestBytes(bytes.subarray(0, 8)), bytes: 8 } : {}),
      ...(damage === 'bytes' ? { bytes: f.bytes.length + 1 } : {}),
      ...(damage === 'width' ? { width: 2 } : {}), ...(damage === 'height' ? { height: 2 } : {}) }
    const reference = manifestReference(f, { image })
    expect((await createEvidenceReader({ root: f.captures })(reference)).status).not.toBe('verified')
    expect(await createCaptureReader(f.captures)(reference)).toBeNull()
  } finally { rmSync(f.root, { recursive: true, force: true }) }
})

test.each(['traversal', 'absolute', 'image-link', 'directory-link', 'root-link', 'top-traversal', 'top-link'])
('governed %s paths fail closed', async mode => {
  const f = captureFixture()
  try {
    let root = f.captures, reference = f.reference
    writeFileSync(join(f.root, 'outside.png'), f.bytes)
    if (mode === 'traversal') reference = manifestReference(f, { image: { ...f.manifest.image, path: '../outside.png' } })
    if (mode === 'absolute') reference = manifestReference(f, { image: { ...f.manifest.image, path: join(f.root, 'outside.png') } })
    if (mode === 'image-link') { rmSync(join(root, 'check.png')); symlinkSync(join(f.root, 'outside.png'), join(root, 'check.png')) }
    if (mode === 'directory-link') { symlinkSync(f.root, join(root, 'link')); reference = manifestReference(f, { image: { ...f.manifest.image, path: 'link/outside.png' } }) }
    if (mode === 'root-link') { root = join(f.root, 'root-link'); symlinkSync(f.captures, root) }
    if (mode === 'top-traversal') { mkdirSync(join(root, 'sub')); reference = { ...reference, path: 'sub/../check.png.json' } }
    if (mode === 'top-link') { symlinkSync(join(root, reference.path), join(root, 'top-link')); reference = { ...reference, path: 'top-link' } }
    expect((await createEvidenceReader({ root })(reference)).status).not.toBe('verified')
    expect(await createCaptureReader(root)(reference)).toBeNull()
  } finally { rmSync(f.root, { recursive: true, force: true }) }
})

test.each([undefined, '.', '/missing-q4-capture-root', '/root/../capture'])('retained governed content requires a trusted safe root %s', async root => {
  const f = captureFixture()
  try {
    const reference = manifestReference(f, { root: f.captures })
    expect((await createEvidenceReader({ root })({ ...reference, path: undefined })).status).not.toBe('verified')
  } finally { rmSync(f.root, { recursive: true, force: true }) }
})

test('ordinary evidence and JSON stay verified without browser packages or a root', async () => {
  for (const content of ['ordinary sanitized evidence', '{"image":{"path":"ordinary.png"}}']) {
    const reference = { content, sanitized: true, sha256: digestBytes(content) }
    expect(await createEvidenceReader()(reference)).toEqual({ status: 'verified', sha256: reference.sha256 })
  }
})
