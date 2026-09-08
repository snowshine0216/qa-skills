import { describe, expect, it } from 'vitest'
import { applyCapture, createCaptureStore, getCapture, putCapture } from '../../lib/evidence/capture.mjs'
import { createSourceIdentity, sha256Hex } from '../../lib/evidence/identity.mjs'

describe('shared captures', () => {
  it('two complaints share one capture object and re-evaluate applicability independently', () => {
    const bytes = Buffer.from('# QA Plan\n## Scenario: login\n')
    const identity = createSourceIdentity({
      kind: 'planner',
      origin: 'local',
      id: 'run-old',
      version: 'run-old',
      digest: sha256Hex(bytes),
      retrievedAt: '2026-09-01T00:00:00.000Z',
      availableAt: '2025-06-01T00:00:00.000Z',
    })
    const store = createCaptureStore()
    const stored = putCapture(store, identity, bytes, { surface: 'library' })
    const shared = getCapture(store, identity)
    expect(shared).toBe(stored)
    expect(getCapture(store, identity).digest).toBe(identity.digest)

    const forA = applyCapture(shared, {
      key: 'BCIN-A',
      surface: 'library',
    }, '2026-01-15T00:00:00.000Z')
    const forB = applyCapture(shared, {
      key: 'BCIN-B',
      surface: 'dossier',
    }, '2026-01-15T00:00:00.000Z')
    expect(forA.status).toBe('applicable')
    expect(forB.status).toBe('not-applicable')
    expect(forB.reason).toBe('surface-mismatch')
    expect(getCapture(store, identity)).toBe(shared)
  })
})
