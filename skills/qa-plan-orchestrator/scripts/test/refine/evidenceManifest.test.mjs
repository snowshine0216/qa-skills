// Moved (buildEvidenceManifest half) from ../refine.evidenceHash.test.mjs
// (batch-7, step 2: evidence manifest) — physical home is now
// lib/refine/evidenceManifest.mjs. The isRefineNoop half moved to
// ./refineNoopGate.test.mjs (step 1), which imports buildEvidenceManifest
// from here as a fixture helper.
import { describe, it, expect } from 'vitest'
import { createHash } from 'node:crypto'
import { buildEvidenceManifest } from '../../lib/refine/evidenceManifest.mjs'

describe('evidence-hash manifest', () => {
  it('hashes each evidence file by content', () => {
    const m = buildEvidenceManifest([{ path: 'context/a.md', content: 'x' }, { path: 'context/b.md', content: 'y' }])
    expect(Object.keys(m.hashes)).toEqual(['context/a.md', 'context/b.md'])
    expect(m.hashes['context/a.md']).toMatch(/^[a-f0-9]{64}$/)
  })

  // Raw-bytes hashing (Task 4.6 reviewer fix): a Buffer must hash its bytes
  // directly, never via a lossy utf8 string decode.
  it('hashes a Buffer by its raw bytes, distinct from the string decode of the same bytes if lossy', () => {
    const buf = Buffer.from([0xff, 0xfe, 0x00, 0x41])
    const m = buildEvidenceManifest([{ path: 'context/bin.md', content: buf }])
    const expected = Buffer.from([0xff, 0xfe, 0x00, 0x41])
    expect(m.hashes['context/bin.md']).toBe(createHash('sha256').update(expected).digest('hex'))
  })
})
