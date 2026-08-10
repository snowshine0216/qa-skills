import { describe, expect, it } from 'vitest'
import { deriveIssueFingerprint, validateSourceRevision } from '../lib/source-revision.mjs'

describe('source revision identity', () => {
  it('accepts only canonical ISO timestamps and derives the exact source fingerprint', () => {
    expect(validateSourceRevision('2026-08-10T00:00:00.000Z')).toBe('2026-08-10T00:00:00.000Z')
    expect(validateSourceRevision('2026-08-10T08:00:00+0800')).toBe('2026-08-10T00:00:00.000Z')
    expect(validateSourceRevision('2026-08-10T08:00:00.000+08:00')).toBe('2026-08-10T00:00:00.000Z')
    expect(deriveIssueFingerprint({ issueKey: 'BCDA-10700', sourceRevision: '2026-08-10T00:00:00.000Z', sanitizedInputHash: 'a'.repeat(64) }))
      .toBe('761db3767736489614d1b4aa73b31c577fc5b0eb8645677a6550f8691413e965')
  })

  it.each([undefined, 0, '2026-08-10', '2026-08-10T00:00:00'])
    ('rejects noncanonical source revision %j', (sourceRevision) => {
      expect(() => validateSourceRevision(sourceRevision)).toThrow('INVALID_SOURCE_REVISION')
    })
})
