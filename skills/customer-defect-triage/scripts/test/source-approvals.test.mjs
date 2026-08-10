import { describe, expect, it } from 'vitest'
import { readFile } from 'node:fs/promises'
import {
  hashSupportActorRegistry,
  resolveCaseStatusSemanticDecision,
  validateCaseStatusSemanticDecision,
  validateSupportActorApproval,
} from '../lib/source-approvals.mjs'

const registry = Object.freeze({ supportActorAccountIds: Object.freeze(['support-2', 'support-1']) })
const registryHash = '8d5b1ea8a0449f095ce98a5c4dcdeba4250d1f44e54259b07ddb3bd08cafe6bb'
const candidateCommit = '0123456789abcdef0123456789abcdef01234567'
const candidateAuthoredAt = '2026-08-09T00:00:00.000Z'
const approvedLiveSupportActorId = '712020:82dc7a64-83b7-48c8-9fe6-ce896a320b6c'

describe('production support actor registry', () => {
  it('declares exactly the reviewer-approved active Jira account ID', async () => {
    const registryFile = new URL('../../config/support-actors.json', import.meta.url)
    const liveRegistry = JSON.parse(await readFile(registryFile, 'utf8'))

    expect(liveRegistry).toEqual({
      schemaVersion: 'customer-defect-triage/support-actors/v1',
      supportActorAccountIds: [approvedLiveSupportActorId],
    })
  })
})

describe('support actor approval', () => {
  it('hashes the canonical account-ID registry independently of order', () => {
    expect(hashSupportActorRegistry(registry)).toBe(registryHash)
    expect(hashSupportActorRegistry({ supportActorAccountIds: ['support-1', 'support-2'] })).toBe(registryHash)
  })

  it('accepts only a non-empty, hash-bound approval with every active account', () => {
    expect(validateSupportActorApproval({
      registry, approval: {
        decision: 'approved', registryHash, approvedBy: 'xuyin', approvedAt: '2026-08-09T00:00:00.000Z',
        activeAccountIds: ['support-1', 'support-2'],
      },
    })).toEqual({ approved: true, activeAccountIds: ['support-1', 'support-2'], registryHash })
  })

  it.each([
    ['empty registry', { supportActorAccountIds: [] }, {}],
    ['unapproved decision', registry, { decision: 'deferred', registryHash, activeAccountIds: ['support-1', 'support-2'] }],
    ['structurally stale hash', registry, { decision: 'approved', registryHash: 'wrong', approvedBy: 'xuyin', approvedAt: '2026-08-09T00:00:00.000Z', activeAccountIds: ['support-1', 'support-2'] }],
    ['inactive account', registry, { decision: 'approved', registryHash, approvedBy: 'xuyin', approvedAt: '2026-08-09T00:00:00.000Z', activeAccountIds: ['support-1'] }],
    ['missing approval timestamp', registry, { decision: 'approved', registryHash, approvedBy: 'xuyin', activeAccountIds: ['support-1', 'support-2'] }],
    ['invalid approval timestamp', registry, { decision: 'approved', registryHash, approvedBy: 'xuyin', approvedAt: 'not-a-timestamp', activeAccountIds: ['support-1', 'support-2'] }],
  ])('fails closed for %s', (_label, candidateRegistry, approval) => {
    expect(validateSupportActorApproval({ registry: candidateRegistry, approval }).approved).toBe(false)
  })

  it.each([
    ['a different candidate commit', { candidateCommit: 'f'.repeat(40), approvedAt: '2026-08-09T01:00:00.000Z' }],
    ['an approval before the candidate commit', { candidateCommit, approvedAt: '2026-08-08T23:59:59.000Z' }],
  ])('fails closed for %s', (_label, freshness) => {
    expect(validateSupportActorApproval({
      registry,
      approval: { decision: 'approved', registryHash, approvedBy: 'xuyin', activeAccountIds: ['support-1', 'support-2'], ...freshness },
      expectedCandidateCommit: candidateCommit,
      candidateAuthoredAt,
    }).approved).toBe(false)
  })
})

describe('Case Status semantic approval', () => {
  it('retains the candidate label when the reviewed decision is deferred', () => {
    expect(resolveCaseStatusSemanticDecision({ decision: 'deferred', fieldId: 'customfield_10128' }))
      .toEqual({ fieldName: 'caseStatusCandidate', fieldId: 'customfield_10128', fieldBound: true, approved: false })
  })

  it.each([
    ['deferred decision without a field ID', { decision: 'deferred', fieldName: 'caseStatusCandidate' }],
    ['deferred decision for a different field', { decision: 'deferred', fieldName: 'caseStatusCandidate', fieldId: 'customfield_99999' }],
    ['approved decision for a different field', { decision: 'approved', fieldName: 'Case Status', fieldId: 'customfield_99999' }],
  ])('fails closed for a %s', (_label, decision) => {
    expect(validateCaseStatusSemanticDecision({
      decision: { ...decision, candidateCommit, reviewedAt: candidateAuthoredAt },
      expectedCandidateCommit: candidateCommit,
      candidateAuthoredAt,
    })).toMatchObject({ approved: false, fieldId: decision.fieldId ?? null })
  })
})
