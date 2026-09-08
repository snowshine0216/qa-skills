import { describe, expect, it } from 'vitest'
import { captureKey, createSourceIdentity, parseViewPlanLink, sha256Hex } from '../../lib/evidence/identity.mjs'

describe('source identity', () => {
  it('records origin, id, exact version, digest, and retrievedAt without inventing availableAt', () => {
    const identity = createSourceIdentity({
      kind: 'portal',
      origin: 'http://127.0.0.1:4173',
      id: 'BCIN-1',
      version: 4,
      digest: sha256Hex('plan'),
      retrievedAt: '2026-09-01T00:00:00.000Z',
    })
    expect(identity).toEqual({
      kind: 'portal',
      origin: 'http://127.0.0.1:4173',
      id: 'BCIN-1',
      version: 4,
      digest: sha256Hex('plan'),
      retrievedAt: '2026-09-01T00:00:00.000Z',
      availableAt: null,
    })
    expect(identity.version).not.toBe('latest')
    expect(Object.isFrozen(identity)).toBe(true)
  })

  it('rejects an unknown kind and never mutates the input', () => {
    const input = Object.freeze({
      kind: 'wiki',
      origin: 'local',
      id: 'x',
      retrievedAt: '2026-09-01T00:00:00.000Z',
    })
    expect(() => createSourceIdentity(input)).toThrow(/kind/i)
  })

  it('builds a capture key from kind, id, version, and digest', () => {
    const identity = createSourceIdentity({
      kind: 'planner',
      origin: 'local',
      id: 'run-a',
      version: 'run-a',
      digest: 'abc',
      retrievedAt: '2026-09-01T00:00:00.000Z',
    })
    expect(captureKey(identity)).toBe(captureKey({ ...identity }))
    expect(captureKey({ ...identity, digest: 'def' })).not.toBe(captureKey(identity))
  })

  it('parses a portal view link into origin and key', () => {
    expect(parseViewPlanLink('http://127.0.0.1:4173/view?key=BCIN-1')).toEqual({
      origin: 'http://127.0.0.1:4173',
      key: 'BCIN-1',
    })
    expect(parseViewPlanLink('http://127.0.0.1:4173/view?key=../etc/passwd')).toBeNull()
  })
})
