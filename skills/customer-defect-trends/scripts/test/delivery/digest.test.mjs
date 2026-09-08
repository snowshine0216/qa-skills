import { describe, expect, it } from 'vitest'
import { bindLink, invalidateAbsence } from '../../lib/delivery/digest.mjs'

const HELLO_SHA256 = '2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824'

describe('bindLink', () => {
  it('QNT-12 links carry source and content digests', () => {
    expect(bindLink({
      snapshotId: 'snap-delivery-1',
      sourceIdentity: 'hello',
      content: 'hello',
    })).toEqual({
      snapshotId: 'snap-delivery-1',
      sourceDigest: HELLO_SHA256,
      contentDigest: HELLO_SHA256,
      locator: null,
    })

    const located = bindLink({
      snapshotId: 'snap-delivery-1',
      sourceIdentity: { locator: 'inventory://v1', id: 'inventory-1' },
      content: 'hello',
    })
    expect(located.snapshotId).toBe('snap-delivery-1')
    expect(located.locator).toBe('inventory://v1')
    expect(located.contentDigest).toBe(HELLO_SHA256)
    expect(located.sourceDigest).toMatch(/^[a-f0-9]{64}$/)
    expect(located.sourceDigest).not.toBe(HELLO_SHA256)
  })
})

describe('invalidateAbsence', () => {
  it('QNT-12 newly indexed old evidence invalidates a dependent absence finding', () => {
    const previousAbsence = {
      status: 'no-evidence',
      searchScope: {
        product: 'Library',
        repo: 'mstr-web',
        from: '2025-01-01T00:00:00.000Z',
        to: '2025-06-01T00:00:00.000Z',
        paths: ['plans/'],
      },
    }

    const invalidated = invalidateAbsence({
      previousAbsence,
      newlyIndexedEvidence: [{
        id: 'old-plan-1',
        product: 'Library',
        repo: 'mstr-web',
        occurredAt: '2025-03-01T00:00:00.000Z',
        path: 'plans/historical.md',
        indexedAt: '2026-09-01T00:00:00.000Z',
      }],
    })
    expect(invalidated.status).toBe('invalidated')
    expect(invalidated.status).not.toBe('no-evidence')

    const outside = invalidateAbsence({
      previousAbsence,
      newlyIndexedEvidence: [{
        id: 'other-product',
        product: 'Workstation',
        repo: 'mstr-desktop',
        occurredAt: '2025-03-01T00:00:00.000Z',
        path: 'plans/historical.md',
      }],
    })
    expect(outside.status).toBe('no-evidence')
  })
})
