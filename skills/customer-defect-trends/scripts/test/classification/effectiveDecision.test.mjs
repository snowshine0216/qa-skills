import { describe, expect, it } from 'vitest'
import { assessRecord } from '../../lib/classification/assess.mjs'
import {
  resolveFieldDecision,
  resolveRecordDecision,
} from '../../lib/classification/effectiveDecision.mjs'
import { adjacentCoverageLookup, matchingCitation } from './fixtures/lookup.mjs'

const NOW = '2026-09-01T00:00:00.000Z'
const VERSIONS = Object.freeze({
  classifierVersion: 'classifier/v1',
  promptVersion: 'prompt/v1',
  rubricVersion: 'rubric/v1',
  policyVersion: 'policy/v1',
})

function classifiedAssessment() {
  const lookup = adjacentCoverageLookup()
  return assessRecord({
    key: 'BCIN-1',
    snapshotId: 'snap-1',
    lookup,
    proposal: {
      deliverySurface: { values: ['Library'], evidenceIds: [lookup.sources[0].identity.id] },
      capability: { values: ['export'], evidenceIds: [lookup.sources[0].identity.id] },
      rca: {
        value: 'missed-test',
        gist: 'Adjacent export coverage omitted the filter permutation.',
        alternatives: [],
        evidenceIds: [lookup.sources[0].identity.id],
      },
      citations: [matchingCitation(lookup.sources[0].identity)],
      supportedClasses: ['missed-test'],
    },
    versions: VERSIONS,
  })
}

describe('resolveFieldDecision', () => {
  it('retains the human value on conflict with candidate and evidenceChanged exposed', () => {
    const decision = resolveFieldDecision({
      field: 'rca',
      proposed: 'process-gap',
      human: { value: 'missed-test', acceptedAt: '2026-08-01T00:00:00.000Z' },
      autoEvent: null,
      authorization: null,
      evidenceChanged: true,
      gatesPass: true,
      now: NOW,
    })
    expect(decision.state).toBe('conflicted')
    expect(decision.effectiveValue).toBe('missed-test')
    expect(decision.currentlyVerified).toBe(false)
    expect(decision.conflict).toEqual({
      prior: 'missed-test',
      candidate: 'process-gap',
      evidenceChanged: true,
    })
  })

  it('keeps human_accepted when the new proposal agrees and evidence is unchanged', () => {
    const decision = resolveFieldDecision({
      field: 'rca',
      proposed: 'missed-test',
      human: { value: 'missed-test', acceptedAt: '2026-08-01T00:00:00.000Z' },
      authorization: null,
      evidenceChanged: false,
      gatesPass: true,
      now: NOW,
    })
    expect(decision.state).toBe('human_accepted')
    expect(decision.currentlyVerified).toBe(true)
  })

  it('never auto_accepted when authorization is absent even if gates pass', () => {
    const decision = resolveFieldDecision({
      field: 'rca',
      proposed: 'missed-test',
      human: null,
      authorization: null,
      evidenceChanged: false,
      gatesPass: true,
      now: NOW,
    })
    expect(decision.state).toBe('proposed')
    expect(decision.state).not.toBe('auto_accepted')
    expect(decision.currentlyVerified).toBe(false)
  })

  it('maps failed gates to proposed or insufficient_evidence without verifying', () => {
    const proposed = resolveFieldDecision({
      field: 'rca',
      proposed: 'missed-test',
      human: null,
      gatesPass: false,
      outcome: 'rejected',
      now: NOW,
    })
    expect(proposed.state).toBe('proposed')
    expect(proposed.currentlyVerified).toBe(false)

    const unknown = resolveFieldDecision({
      field: 'rca',
      proposed: null,
      human: null,
      gatesPass: false,
      outcome: 'insufficient_evidence',
      now: NOW,
    })
    expect(unknown.state).toBe('insufficient_evidence')
    expect(unknown.currentlyVerified).toBe(false)
  })

  it('withdraws an automatic field while retaining history', () => {
    const previous = { value: 'missed-test', state: 'auto_accepted' }
    const decision = resolveFieldDecision({
      field: 'rca',
      proposed: 'missed-test',
      human: null,
      autoEvent: { state: 'auto_accepted', withdrawn: true, previous },
      authorization: null,
      evidenceChanged: true,
      gatesPass: true,
      now: NOW,
    })
    expect(['withdrawn', 'needs_review']).toContain(decision.state)
    expect(decision.currentlyVerified).toBe(false)
    expect(decision.history).toEqual(expect.arrayContaining([previous]))
  })
})

describe('resolveRecordDecision', () => {
  it('qualifying/accepting deliverySurface does not accept rca or capability', () => {
    const assessment = classifiedAssessment()
    const result = resolveRecordDecision({
      assessment,
      humanOverlay: {
        deliverySurface: { value: ['Library'], acceptedAt: '2026-08-01T00:00:00.000Z' },
      },
      authorization: {
        fields: ['deliverySurface', 'capability', 'rca'],
        groups: ['all'],
      },
      now: NOW,
    })
    expect(result.deliverySurface.state).toBe('human_accepted')
    expect(result.deliverySurface.currentlyVerified).toBe(true)
    expect(result.capability.state).toBe('proposed')
    expect(result.rca.state).toBe('proposed')
    expect(result.capability.state).not.toBe('auto_accepted')
    expect(result.rca.state).not.toBe('human_accepted')
    expect(result.currentlyVerifiedFields).toEqual(['deliverySurface'])
  })

  it('does not count conflicted values as currently verified', () => {
    const assessment = classifiedAssessment()
    const result = resolveRecordDecision({
      assessment,
      humanOverlay: {
        rca: { value: 'spec-gap', acceptedAt: '2026-08-01T00:00:00.000Z' },
      },
      authorization: null,
      now: NOW,
      evidenceChanged: true,
    })
    expect(result.rca.state).toBe('conflicted')
    expect(result.rca.currentlyVerified).toBe(false)
    expect(result.currentlyVerifiedFields).not.toContain('rca')
  })
})
