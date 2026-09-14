import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { assessDecisionRefs, validateContract, verifyRequirementBaselineSource } from '../../scripts/lib/contract/schema.mjs';
import { baselineEntries, expectContractIssue, fixtureSourceText, makeRecoveryContract } from './fixtures/contract.mjs';

describe('validateContract', () => {
  it('accepts an approved amendment bound to requirement digest and contract revision', () => {
    const contract = makeRecoveryContract();
    const baseline = contract.requirementBaseline.entries[0];
    const proposedAcceptanceText = 'Clarified R01 acceptance text';
    contract.amendments = [{ id: 'AMD-R01-1', requirementId: 'R01',
      originalRequirement: baseline.acceptanceText, originalAcceptanceTextDigest: baseline.acceptanceTextDigest,
      contractRevision: 1, proposedChange: 'Clarify wording without weakening behavior', proposedAcceptanceText,
      proposedAcceptanceTextDigest: createHash('sha256').update(proposedAcceptanceText).digest('hex'),
      reason: 'Resolve reviewed ambiguity', evidenceRefs: ['review:evidence-1'],
      decisionStatus: 'approved', userDecisionRef: 'user-message:amendment-approval',
    }];
    expect(validateContract(contract)).toEqual({ valid: true, issues: [] });
  });
  it('rejects amendment digest/revision drift and false approval', () => {
    const wrongDigest = makeRecoveryContract();
    const baseline = wrongDigest.requirementBaseline.entries[0];
    wrongDigest.amendments = [{ id: 'AMD-1', requirementId: 'R01', originalRequirement: baseline.acceptanceText, originalAcceptanceTextDigest: 'b'.repeat(64), contractRevision: 1, proposedChange: 'change', proposedAcceptanceText: 'replacement', proposedAcceptanceTextDigest: createHash('sha256').update('replacement').digest('hex'), reason: 'reason', evidenceRefs: ['evidence'], decisionStatus: 'pending', userDecisionRef: null }];
    const wrongRevision = structuredClone(wrongDigest);
    wrongRevision.amendments[0].originalAcceptanceTextDigest = baseline.acceptanceTextDigest;
    wrongRevision.amendments[0].contractRevision = 2;
    const pendingWithApproval = structuredClone(wrongDigest);
    pendingWithApproval.amendments[0].originalAcceptanceTextDigest = baseline.acceptanceTextDigest;
    pendingWithApproval.amendments[0].userDecisionRef = 'user-message:stage-0';
    const approvedWithStage0 = structuredClone(pendingWithApproval);
    approvedWithStage0.amendments[0].decisionStatus = 'approved';
    approvedWithStage0.amendments[0].userDecisionRef = approvedWithStage0.approvedPlan.approvalRef;
    for (const contract of [wrongDigest, wrongRevision, pendingWithApproval, approvedWithStage0]) {
      expect(validateContract(contract).issues).toEqual(expect.arrayContaining([
        expect.objectContaining({ code: 'INVALID_AMENDMENT' }),
      ]));
    }
  });
  it('rejects a changed R11 row against the separately frozen source baseline', () => {
    const contract = makeRecoveryContract(); contract.requirements.find(({ id }) => id === 'R11').acceptanceTextDigest = 'c'.repeat(64);
    expectContractIssue(contract, 'REQUIREMENT_BASELINE_MISMATCH');
  });
  it('rejects a self-consistent alternate R11 contract against injected source text', () => {
    const contract = makeRecoveryContract();
    const baseline = contract.requirementBaseline.entries.find(({ id }) => id === 'R11');
    baseline.acceptanceText = 'Alternate R11 acceptance';
    baseline.acceptanceTextDigest = createHash('sha256').update(baseline.acceptanceText).digest('hex');
    contract.requirements.find(({ id }) => id === 'R11').acceptanceTextDigest = baseline.acceptanceTextDigest;
    expect(verifyRequirementBaselineSource({ contract, sourceText: fixtureSourceText })).toMatchObject({ valid: false,
      issues: expect.arrayContaining([expect.objectContaining({ code: 'REQUIREMENT_SOURCE_BASELINE_MISMATCH', path: 'requirementBaseline.entries.R11' })]) });
    expect(verifyRequirementBaselineSource({ contract: makeRecoveryContract(), sourceText: `${fixtureSourceText}\n` }).issues).toEqual(expect.arrayContaining([expect.objectContaining({ code: 'REQUIREMENT_SOURCE_DIGEST_MISMATCH' })]));
  });
  it('rejects duplicate/conflicting gates and requires exactly one Stage 2 reference', () => {
    const duplicate = makeRecoveryContract();
    duplicate.decisionGates.push({ ...duplicate.decisionGates[0], status: 'approved', userDecisionRef: 'user-message:new-design-approval' });
    const repeatedRef = makeRecoveryContract();
    repeatedRef.stages['2'].decisionRefs.push('D-NAV-01');
    expectContractIssue(duplicate, 'DUPLICATE_DECISION_GATE');
    expectContractIssue(repeatedRef, 'MISSING_STAGE_DECISION_GATE');
  });
  it('exposes the Stage 2 decision-readiness seam without treating pending as approved', () => {
    const contract = makeRecoveryContract();
    expect(assessDecisionRefs({ contract, stageId: '2' })).toMatchObject({ ready: false, issues: [expect.objectContaining({ code: 'PENDING_DECISION_GATE' })] });
    contract.decisionGates[0] = { ...contract.decisionGates[0], status: 'approved', userDecisionRef: 'user-message:new-design-approval' };
    expect(assessDecisionRefs({ contract, stageId: '2' })).toEqual({ ready: true, issues: [] });
  });
  it('rejects final-base drift from the reviewed topology', () => {
    const contract = makeRecoveryContract(); contract.repo.finalBase = 'release';
    expectContractIssue(contract, 'INVALID_FINAL_BASE');
  });
  it('validates and freezes unique safe metadata-only stage paths', () => {
    const valid = makeRecoveryContract(); valid.stages['1'].metadataOnlyChanges = ['docs/handoffs/stage-1.md'];
    expect(validateContract(valid)).toEqual({ valid: true, issues: [] });
    for (const metadataOnlyChanges of [['../handoff.md'], ['handoff.md', 'handoff.md'], [], 'handoff.md']) {
      const invalid = makeRecoveryContract(); invalid.stages['1'].metadataOnlyChanges = metadataOnlyChanges;
      expectContractIssue(invalid, 'INVALID_METADATA_ONLY_CHANGES', 'stages.1.metadataOnlyChanges');
    }
    expect(validateContract(makeRecoveryContract())).toEqual({ valid: true, issues: [] });
  });
});
