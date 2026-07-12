import { describe, it, expect } from 'vitest'
import { buildEvidenceManifest, isRefineNoop } from '../lib/refine.mjs'

describe('evidence-hash manifest', () => {
  it('hashes each evidence file by content', () => {
    const m = buildEvidenceManifest([{ path: 'context/a.md', content: 'x' }, { path: 'context/b.md', content: 'y' }])
    expect(Object.keys(m.hashes)).toEqual(['context/a.md', 'context/b.md'])
    expect(m.hashes['context/a.md']).toMatch(/^[a-f0-9]{64}$/)
  })
  it('detects a no-op when hash sets are identical', () => {
    const a = buildEvidenceManifest([{ path: 'c/a.md', content: 'x' }])
    const b = buildEvidenceManifest([{ path: 'c/a.md', content: 'x' }])
    expect(isRefineNoop(a, b)).toBe(true)
  })
  it('detects change on an edit, add, or delete', () => {
    const base = buildEvidenceManifest([{ path: 'c/a.md', content: 'x' }])
    expect(isRefineNoop(base, buildEvidenceManifest([{ path: 'c/a.md', content: 'EDITED' }]))).toBe(false)
    expect(isRefineNoop(base, buildEvidenceManifest([{ path: 'c/a.md', content: 'x' }, { path: 'c/b.md', content: 'z' }]))).toBe(false)
    expect(isRefineNoop(base, buildEvidenceManifest([]))).toBe(false)
  })
})
