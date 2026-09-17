import { describe, expect, test } from 'vitest'
import { validateApproval } from '../../scripts/lib/evidence/approval.mjs'
import { createClosureEvidenceDigest } from '../../scripts/lib/evidence/closureEvidence.mjs'

const hash = value => value.repeat(64)
const stage = {
  id: '0',
  automated: [{ id: 'A0.1' }, { id: 'A0.2' }],
  visual: [{ id: 'E0.1' }],
}
const fixture = () => ({
  receipts: {
    candidateCommit: 'candidate-1',
    candidateTreeDigest: hash('a'),
    sourceBundleDigests: [hash('b')],
    bindings: { codeDigest: hash('c'), sourceDigest: hash('d'), referenceDigest: hash('e') },
    testRuns: [
      { evidenceId: 'A0.1', reportArtifact: { path: 'reports/a1.json', sha256: hash('1') }, counts: { passed: 4 } },
      { evidenceId: 'A0.2', reportArtifact: { path: 'reports/a2.json', sha256: hash('2') }, counts: { passed: 1 } },
    ],
    visualArtifacts: [{ evidenceId: 'E0.1', artifacts: [{ path: 'screens/e1.png', sha256: hash('3'), kind: 'png' }] }],
  },
  identities: {
    dispatchPacketDigest: hash('f'),
    candidateCommit: 'candidate-1',
    candidateTreeDigest: hash('a'),
    codeDigest: hash('c'),
    sourceDigest: hash('d'),
    sourceBundleDigests: [hash('b')],
    referenceDigest: hash('e'),
    baselineInventoryDigest: hash('4'),
    currentInventoryDigest: hash('5'),
    ownershipDigest: hash('6'),
  },
})
const approval = evidenceDigest => ({
  schema: 'cdt-stage-approval/v1', source: 'user-message', reviewerKind: 'user',
  userMessageRef: 'user-message:turn-42', decision: 'accepted', scope: 'stage-evidence-packet',
  stageId: '0', evidenceDigest, evidenceIds: ['A0.1', 'A0.2', 'E0.1'],
})

describe('canonical closure evidence', () => {
  test('post-acceptance A/E or candidate identity mutation invalidates approval while dispatch stays fixed', () => {
    const accepted = fixture()
    const baseline = createClosureEvidenceDigest({ stage, ...accepted })
    expect(baseline).toMatchObject({ valid: true, packet: { schema: 'cdt-closure-evidence/v1',
      stageId: '0', evidenceIds: ['A0.1', 'A0.2', 'E0.1'] }, issues: [] })
    const acceptedApproval = approval(baseline.digest)
    expect(validateApproval({ approval: acceptedApproval, evidenceDigest: baseline.digest,
      evidenceValid: true, stage })).toEqual({ valid: true, issues: [] })

    const mutations = [
      value => { value.receipts.testRuns[0].counts.passed = 3 },
      value => { value.receipts.visualArtifacts[0].artifacts[0].path = 'screens/changed.png' },
      value => { value.receipts.visualArtifacts[0].artifacts[0].sha256 = hash('7') },
      value => { value.identities.candidateCommit = 'candidate-2' },
      value => { value.identities.currentInventoryDigest = hash('8') },
      value => { value.identities.sourceDigest = hash('9') },
      value => { value.identities.referenceDigest = hash('0') },
    ]
    for (const mutate of mutations) {
      const changed = structuredClone(accepted)
      mutate(changed)
      expect(changed.identities.dispatchPacketDigest).toBe(accepted.identities.dispatchPacketDigest)
      const current = createClosureEvidenceDigest({ stage, ...changed })
      expect(current.digest).not.toBe(baseline.digest)
      expect(validateApproval({ approval: acceptedApproval, evidenceDigest: current.digest,
        evidenceValid: current.valid, stage }).valid).toBe(false)
    }
  })

  test('requires the exact union of mandatory automated and visual evidence IDs', () => {
    const value = fixture()
    value.receipts.testRuns.pop()
    const result = createClosureEvidenceDigest({ stage, ...value })
    expect(result.valid).toBe(false)
    expect(result.issues.map(({ code }) => code)).toContain('CLOSURE_EVIDENCE_ID_MISMATCH')
  })

  test('binds accepted limitation decision attempts and proof without changing legacy packet shape', () => {
    const value = fixture()
    const legacy = createClosureEvidenceDigest({ stage, ...value })
    expect(Object.keys(legacy.packet)).toEqual(['schema', 'stageId', 'evidenceIds', 'automatedReports', 'visualArtifacts', 'identities'])
    value.receipts.testRuns[0].acceptedLimitation = { schema: 'cdt-stage-evidence-limitation/v1',
      decisionArtifact: { path: 'decision.json', sha256: hash('7') },
      sourceAttempts: [{ path: 'attempt.json', sha256: hash('8') }],
      requiredTestsProof: { receipt: { path: 'proof.json', sha256: hash('9') } } }
    const limited = createClosureEvidenceDigest({ stage, ...value })
    expect(limited.digest).not.toBe(legacy.digest)
    value.receipts.testRuns[0].acceptedLimitation.sourceAttempts[0].sha256 = hash('0')
    expect(createClosureEvidenceDigest({ stage, ...value }).digest).not.toBe(limited.digest)
  })
})
