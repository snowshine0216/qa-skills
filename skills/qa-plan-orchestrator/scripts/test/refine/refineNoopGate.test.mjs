// Moved (isRefineNoop half) from ../refine.evidenceHash.test.mjs (batch-7,
// step 1: baseline parse-lint and no-op decisions) — physical home is now
// lib/refine/refineNoopGate.mjs. buildEvidenceManifest (used here purely as a
// fixture helper) lives at its own physical home, lib/refine/evidenceManifest.mjs
// (step 2) — imported directly, not through refine.mjs.
import { describe, it, expect } from 'vitest'
import { isRefineNoop } from '../../lib/refine/refineNoopGate.mjs'
import { buildEvidenceManifest } from '../../lib/refine/evidenceManifest.mjs'

describe('isRefineNoop', () => {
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

  // New coverage (batch-7): defaults for missing/malformed manifest args had
  // no direct unit test before (only exercised indirectly via runRefine's
  // `prevManifest = (await readJson(...)) || { hashes: {} }` fallback).
  it('treats an undefined or hashless manifest as an empty hash set, never throwing', () => {
    expect(isRefineNoop(undefined, undefined)).toBe(true)
    expect(isRefineNoop({}, {})).toBe(true)
    expect(isRefineNoop(undefined, buildEvidenceManifest([{ path: 'c/a.md', content: 'x' }]))).toBe(false)
  })
})
