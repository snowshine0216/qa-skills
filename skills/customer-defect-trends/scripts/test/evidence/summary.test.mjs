import { describe, expect, it } from 'vitest'
import { evidenceSummary } from '../../lib/evidence/summary.mjs'

describe('evidenceSummary', () => {
  it('keeps unknown as unknown and never reports no-test for unknown evidence', () => {
    const summary = evidenceSummary({
      evidenceStatus: 'unknown',
      planned: { status: 'unknown', scenarios: [] },
      executed: { status: 'unknown', attempts: [] },
    }, {
      outcome: 'insufficient_evidence',
      proposed: { rca: { testingGapSubtype: null, gist: 'Acme Fixture Co INC0012345' } },
    })
    expect(summary.status).toBe('unknown')
    expect(summary.plannedStatus).toBe('unknown')
    expect(summary.executedStatus).toBe('unknown')
    expect(summary.failedGate).toBeNull()
    expect(summary.sourceVersion).toBeNull()
    expect(summary.testedIdentity).toBeNull()
    expect(summary.deliveredIdentity).toBeNull()
    expect(summary.nextAction).toBeNull()
    expect(JSON.stringify(summary)).not.toMatch(/no-test/)
    expect(JSON.stringify(summary)).not.toMatch(/INC0012345|Acme Fixture Co/)
  })

  it('carries exact-test-not-run separately from coverage absence', () => {
    const exact = evidenceSummary({
      evidenceStatus: 'supported',
      planned: { status: 'supported', scenarios: [{ id: 's1' }] },
      executed: { status: 'partial', attempts: [] },
    }, {
      proposed: { rca: { testingGapSubtype: 'exact-test-not-run', confidence: { provisionalScore: 0.4 } } },
    })
    expect(exact.testingGapSubtype).toBe('exact-test-not-run')
    expect(exact.status).toBe('supported')
    expect(exact.provisionalScore).toBe(0.4)
    const absence = evidenceSummary({
      evidenceStatus: 'supported',
      planned: { status: 'supported', scenarios: [] },
      executed: { status: 'unknown', attempts: [] },
    }, { proposed: { rca: { testingGapSubtype: 'no-test' } } })
    expect(absence.testingGapSubtype).toBe('no-test')
    expect(absence.testingGapSubtype).not.toBe('exact-test-not-run')
  })

  it('carries failed gate, identities, and next action from lookup then assessment', () => {
    const fromLookup = evidenceSummary({
      evidenceStatus: 'supported',
      failedGate: 'plan-identity',
      sourceVersion: 'plan-v3',
      testedIdentity: 'tested-lib-a',
      deliveredIdentity: 'delivered-lib-a',
      nextAction: 'rerun-exact-test',
      planned: { status: 'supported', scenarios: [{ id: 's1' }] },
      executed: { status: 'partial', attempts: [] },
    }, { proposed: { rca: { testingGapSubtype: 'exact-test-not-run' } } })
    expect(fromLookup).toMatchObject({
      failedGate: 'plan-identity',
      sourceVersion: 'plan-v3',
      testedIdentity: 'tested-lib-a',
      deliveredIdentity: 'delivered-lib-a',
      nextAction: 'rerun-exact-test',
    })
    const fromNested = evidenceSummary({
      evidenceStatus: 'partial',
      planned: { status: 'supported', scenarios: [], version: 'plan-v2' },
      executed: { status: 'unknown', attempts: [], artifactId: 'tested-nested' },
      delivered: { artifactId: 'delivered-nested' },
    }, {
      failedGate: 'gate-from-assessment',
      nextAction: 'supply-feature-id',
    })
    expect(fromNested).toMatchObject({
      failedGate: 'gate-from-assessment',
      sourceVersion: 'plan-v2',
      testedIdentity: 'tested-nested',
      deliveredIdentity: 'delivered-nested',
      nextAction: 'supply-feature-id',
    })
  })
})
