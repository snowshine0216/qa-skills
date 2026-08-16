import { describe, expect, it } from 'vitest'
import roster from '../../../config/eligible-roster.json' with { type: 'json' }
import { bodyFree } from '../../lib/owner/bodyFree.mjs'
import { evidenceSha256 } from '../../lib/owner/evidenceHash.mjs'
import { adjudicateOwnerGroundTruth } from '../../lib/owner/adjudication.mjs'
import { freezeOwnerEvaluation } from '../../lib/owner/evaluation.mjs'
import { approveEligibleRoster, hashRosterPolicy, loadEligibleRoster } from '../../lib/owner/rosterPolicy.mjs'
import { buildRawProcessorLedger } from '../../lib/owner/rawLedger.mjs'
import {
  AS_OF_CUTOFF,
  CANDIDATE_ACCOUNT_IDS,
  CANDIDATE_COMMIT,
  CANDIDATE_TREE,
  SANITIZED_HISTORY,
} from './fixtures.mjs'
import { commentEvidence, issueContext, validApproval } from './rosterFixtures.mjs'

const policy = () => loadEligibleRoster(roster)
const rosterPolicy = () => approveEligibleRoster({
  policy: policy(),
  approval: validApproval({ policy: policy(), hashRosterPolicy }),
})

const corpusManifest = (ledger) => ({
  schemaVersion: 'customer-defect-triage/owner-corpus-manifest/v1',
  candidateCommit: CANDIDATE_COMMIT,
  candidateTree: CANDIDATE_TREE,
  projects: ['BCFR', 'BCED', 'BCDA', 'BCVE', 'BCIN'],
  jiraAsOf: AS_OF_CUTOFF,
  generations: ledger
    .filter((row) => row.schemaVersion === 'customer-defect-triage/comment-processor-ledger/v1')
    .map((row) => ({
      issueKey: row.issueKey,
      lifecycleGeneration: row.lifecycleGeneration,
      commentId: row.commentId,
    })),
})

describe('owner adjudication and freeze', () => {
  it('appends a later correction instead of rewriting the prior measurement', () => {
    const firstComments = [commentEvidence({
      commentId: 'first-xuyin',
      accountId: CANDIDATE_ACCOUNT_IDS.xuyin,
      created: '2026-08-05T05:10:00.000Z',
      issueKey: 'BCFR-300',
    })]
    const first = adjudicateOwnerGroundTruth({
      ledger: firstComments,
      rosterPolicy: rosterPolicy(),
      issues: [issueContext({ issueKey: 'BCFR-300' })],
      reviewer: 'xuyin',
      asOf: '2026-08-05T06:00:00.000Z',
    })
    const second = adjudicateOwnerGroundTruth({
      ledger: [
        ...firstComments,
        commentEvidence({
          commentId: 'later-pchen',
          accountId: CANDIDATE_ACCOUNT_IDS.pchen,
          created: '2026-08-05T07:00:00.000Z',
          issueKey: 'BCFR-300',
        }),
      ],
      rosterPolicy: rosterPolicy(),
      issues: [issueContext({ issueKey: 'BCFR-300' })],
      reviewer: 'xuyin',
      asOf: AS_OF_CUTOFF,
      priorMeasurements: first.measurements,
    })

    expect(first.measurements).toHaveLength(1)
    expect(second.measurements).toHaveLength(2)
    expect(second.measurements[0]).toEqual(first.measurements[0])
    expect(second.measurements[0].processedBy.map(({ accountId }) => accountId))
      .toEqual([CANDIDATE_ACCOUNT_IDS.xuyin])
    expect(second.measurements[1].processedBy.map(({ accountId }) => accountId)).toEqual([
      CANDIDATE_ACCOUNT_IDS.xuyin,
      CANDIDATE_ACCOUNT_IDS.pchen,
    ])
    expect(bodyFree(second)).toBe(true)
  })

  it('records every included and excluded lifecycle generation', () => {
    const ledger = buildRawProcessorLedger(SANITIZED_HISTORY)
    const adjudication = adjudicateOwnerGroundTruth({
      ledger,
      rosterPolicy: rosterPolicy(),
      issues: [
        issueContext({
          issueKey: 'BCDA-10700',
          project: 'BCDA',
          membershipReason: 'not_triage_eligible',
          included: true,
        }),
        issueContext({
          issueKey: 'BCFR-100',
          lifecycleGeneration: 2,
          included: false,
          excludeReason: 'sample_exclusion',
        }),
      ],
      reviewer: 'xuyin',
      asOf: AS_OF_CUTOFF,
    })
    const identities = adjudication.records.map((row) => `${row.issueKey}:${row.lifecycleGeneration}`).toSorted()

    expect(identities).toEqual(['BCDA-10700:1', 'BCFR-100:2'])
    expect(adjudication.records.find((row) => row.issueKey === 'BCDA-10700')).toMatchObject({
      included: true,
      membershipReason: 'not_triage_eligible',
    })
    expect(adjudication.records.find((row) => row.issueKey === 'BCFR-100')).toMatchObject({
      included: false,
      reason: 'sample_exclusion',
    })
  })

  it('binds leakage and split hashes on a frozen evaluation', () => {
    const ledger = buildRawProcessorLedger(SANITIZED_HISTORY)
    const adjudication = adjudicateOwnerGroundTruth({
      ledger,
      rosterPolicy: rosterPolicy(),
      issues: [
        issueContext({
          issueKey: 'BCDA-10700',
          project: 'BCDA',
          membershipReason: 'not_triage_eligible',
        }),
        issueContext({
          issueKey: 'BCFR-100',
          lifecycleGeneration: 2,
          included: false,
          excludeReason: 'holdout_reserved',
        }),
      ],
      reviewer: 'xuyin',
      asOf: AS_OF_CUTOFF,
    })
    const corpus = corpusManifest(ledger)
    const frozen = freezeOwnerEvaluation({
      corpusManifest: corpus,
      ledger,
      rosterPolicy: rosterPolicy(),
      adjudication,
      reviewer: 'xuyin',
      samplingMethod: 'stratified',
      holdoutMethod: 'held-out',
      holdoutGenerationIds: ['BCFR-100:2'],
    })
    const leaked = freezeOwnerEvaluation({
      corpusManifest: corpus,
      ledger,
      rosterPolicy: rosterPolicy(),
      adjudication,
      reviewer: 'xuyin',
      samplingMethod: 'stratified',
      holdoutMethod: 'held-out',
      holdoutGenerationIds: ['BCDA-10700:1', 'BCFR-100:2'],
      trainGenerationIds: ['BCDA-10700:1'],
    })

    expect(frozen.leakageCheckPass).toBe(true)
    expect(frozen.splits.holdout).toEqual(['BCFR-100:2'])
    expect(frozen.splits.train).toEqual(['BCDA-10700:1'])
    expect(frozen.leakage.trainHash).toBe(evidenceSha256(frozen.splits.train))
    expect(frozen.leakage.holdoutHash).toBe(evidenceSha256(frozen.splits.holdout))
    expect(frozen.leakage.overlappingGenerationCount).toBe(0)
    expect(frozen.contentSha256).toMatch(/^[0-9a-f]{64}$/)
    expect(leaked.leakageCheckPass).toBe(false)
    expect(leaked.leakage.overlappingGenerationCount).toBe(1)
    expect(bodyFree(frozen)).toBe(true)
  })

  it('keeps the sixteen-comment BCDA-10700 shape not triage eligible', () => {
    const ledger = buildRawProcessorLedger(SANITIZED_HISTORY)
    const adjudication = adjudicateOwnerGroundTruth({
      ledger,
      rosterPolicy: rosterPolicy(),
      issues: [issueContext({
        issueKey: 'BCDA-10700',
        project: 'BCDA',
        membershipReason: 'not_triage_eligible',
        currentAssignee: CANDIDATE_ACCOUNT_IDS.xuyin,
      })],
      reviewer: 'xuyin',
      asOf: AS_OF_CUTOFF,
    })
    const record = adjudication.records.find((row) => row.issueKey === 'BCDA-10700')
    const comments = ledger.filter((row) => row.issueKey === 'BCDA-10700')

    expect(comments).toHaveLength(16)
    expect(record.membershipReason).toBe('not_triage_eligible')
    expect(record.included).toBe(true)
    expect(record.currentAssignee).toBe(CANDIDATE_ACCOUNT_IDS.xuyin)
    expect(record.processedBy.map(({ accountId }) => accountId).toSorted()).toEqual([
      CANDIDATE_ACCOUNT_IDS.pchen,
      CANDIDATE_ACCOUNT_IDS.xuyin,
    ].toSorted())
    expect(record.processedBy.every((row) => row.reasons.includes('roster_comment'))).toBe(true)
    expect(record.processingEvidenceStatus).toBe('complete')
    expect(JSON.stringify(record)).not.toMatch(/customer body|Sensitive Name|displayName/i)
  })

  it('fails closed when freeze runs without a valid roster approval', () => {
    const ledger = buildRawProcessorLedger(SANITIZED_HISTORY)
    expect(() => freezeOwnerEvaluation({
      corpusManifest: corpusManifest(ledger),
      ledger,
      rosterPolicy: policy(),
      adjudication: { records: [], measurements: [] },
      reviewer: 'xuyin',
      samplingMethod: 'stratified',
      holdoutMethod: 'held-out',
    })).toThrow(/valid roster approval/i)
  })
})
