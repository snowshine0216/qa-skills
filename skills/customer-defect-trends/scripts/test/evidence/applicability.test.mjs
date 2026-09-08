import { describe, expect, it } from 'vitest'
import { evaluateApplicability, historicalTime, selectApplicableVersion } from '../../lib/evidence/applicability.mjs'
import { createSourceIdentity } from '../../lib/evidence/identity.mjs'

const retrievedAt = '2026-09-01T00:00:00.000Z'

const candidate = ({ id, availableAt = null, createdAt = null, mtime = null }) => ({
  identity: createSourceIdentity({
    kind: 'planner',
    origin: 'local',
    id,
    version: id,
    digest: id,
    retrievedAt,
    availableAt,
  }),
  createdAt,
  mtime,
})

describe('applicability', () => {
  it('EVD-03 latest plan after cutoff is not historical coverage', () => {
    const latest = candidate({
      id: 'run-new',
      availableAt: '2026-08-01T00:00:00.000Z',
    })
    const selected = selectApplicableVersion({
      candidates: [latest],
      cutoffAt: '2026-01-15T00:00:00.000Z',
    })
    expect(selected.status).toBe('not-applicable')
    expect(selected.reason).toBe('postdates-cutoff')
    expect(selected.selectedIdentity).toBeNull()
  })

  it('EVD-04 older applicable planner run selected, not latest', () => {
    const older = candidate({
      id: 'run-old',
      availableAt: '2025-06-01T00:00:00.000Z',
      createdAt: '2025-06-01T00:00:00.000Z',
    })
    const latest = candidate({
      id: 'run-new',
      availableAt: '2026-08-01T00:00:00.000Z',
    })
    const selected = selectApplicableVersion({
      candidates: [latest, older],
      cutoffAt: '2026-01-15T00:00:00.000Z',
    })
    expect(selected.status).toBe('applicable')
    expect(selected.selectedIdentity.id).toBe('run-old')
    expect(selected.selectedIdentity.id).not.toBe('run-new')
  })

  it('EVD-09 portal file mtime is not a trustworthy availableAt', () => {
    const current = candidate({
      id: 'BCIN-1',
      mtime: '2026-08-20T00:00:00.000Z',
    })
    expect(historicalTime(current)).toBeNull()
    const selected = selectApplicableVersion({
      candidates: [current],
      cutoffAt: '2026-01-15T00:00:00.000Z',
    })
    expect(selected.status).toBe('unknown')
    expect(selected.reason).toBe('missing-historical-identity')
    expect(selected.selectedIdentity).toBeNull()
  })

  it('missing historical identity is unknown, not a gap', () => {
    expect(evaluateApplicability({
      identity: null,
      complaint: { key: 'BCIN-1' },
      cutoffAt: '2026-01-15T00:00:00.000Z',
    })).toMatchObject({
      status: 'unknown',
      reason: 'missing-historical-identity',
      selectedIdentity: null,
    })
  })

  it('re-evaluates the same capture per complaint surface and cutoff', () => {
    const identity = createSourceIdentity({
      kind: 'planner',
      origin: 'local',
      id: 'run-old',
      version: 'run-old',
      digest: 'abc',
      retrievedAt,
      availableAt: '2025-06-01T00:00:00.000Z',
    })
    const forA = evaluateApplicability({
      identity,
      complaint: { key: 'BCIN-A', surface: 'library' },
      cutoffAt: '2026-01-15T00:00:00.000Z',
      surface: 'library',
    })
    const forB = evaluateApplicability({
      identity,
      complaint: { key: 'BCIN-B', surface: 'dossier' },
      cutoffAt: '2026-01-15T00:00:00.000Z',
      surface: 'library',
    })
    expect(forA.status).toBe('applicable')
    expect(forB.status).toBe('not-applicable')
    expect(forB.reason).toBe('surface-mismatch')
  })
})
