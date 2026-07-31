import { describe, expect, it } from 'vitest'
import { outputFolderIdentity, snapshotDigest } from '../lib/snapshotIdentity.mjs'

describe('snapshot identity', () => {
  it('is deterministic and changes with mapped artifact metadata', () => {
    const rows = [{ relPath: 'a.md', size: 3, mtimeIso: '2026-08-01T00:00:00.000Z' }]
    expect(snapshotDigest(rows)).toBe(snapshotDigest([...rows]))
    expect(snapshotDigest(rows)).not.toBe(snapshotDigest([{ ...rows[0], size: 4 }]))
  })

  it('distinguishes copied folders that share a basename', () => {
    expect(outputFolderIdentity('/tmp/copy-a/SAME-1'))
      .not.toBe(outputFolderIdentity('/tmp/copy-b/SAME-1'))
  })
})
