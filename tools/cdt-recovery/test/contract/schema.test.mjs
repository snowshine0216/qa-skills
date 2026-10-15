import { readRecoveredAuthorityBytes } from '../cli/fixtures/recoveredAuthority.mjs'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { validateContract, verifyRequirementBaselineSource } from '../../scripts/lib/contract/schema.mjs'
import { expectContractIssue, makeRecoveryContract, repoRoot } from './fixtures/contract.mjs'

describe('validateContract', () => {

  it('validates the tracked execution contract and every approved plan digest', () => {
    const contract = JSON.parse(readFileSync(join(repoRoot, 'docs/plans/customer-defect-trends-recovery/execution-contract.json')));
    const digestFile = (path) => createHash('sha256').update(readRecoveredAuthorityBytes(path)).digest('hex');
    const actualPlanDigests = contract.approvedPlan.digestSet.map(({ path }) => ({ path, sha256: digestFile(path) }));
    expect(validateContract(contract)).toEqual({ valid: true, issues: [] });
    expect(actualPlanDigests).toEqual(contract.approvedPlan.digestSet.map(({ path, sha256 }) => ({ path, sha256 })));
    expect(digestFile(contract.reference.manifestPath)).toBe(contract.reference.sha256);
    expect(digestFile('.codex/agents/implementer.toml')).toBe(contract.modelPolicy.configurationDigest);
    const sourceText = readRecoveredAuthorityBytes(contract.requirementBaseline.sourcePath).toString('utf8');
    expect(verifyRequirementBaselineSource({ contract, sourceText })).toEqual({ valid: true, issues: [] });
    const sourceRows = sourceText.split('\n')
    .filter((line) => /^\| R\d{2} \|/.test(line)).map((line) => { const cells = line.split('|'); return { id: cells[1].trim(), acceptanceText: cells[3].trim() }; });
    expect(contract.requirementBaseline.entries.map(({ id, acceptanceText }) => ({ id, acceptanceText }))).toEqual(sourceRows);
  });

  it('accepts the required cdt-stage-contract/v1 topology', () => {
    expect(validateContract(makeRecoveryContract())).toEqual({ valid: true, issues: [] });
  });

  it('requires a reviewed personal repository declaration and exact transition artifact paths', () => {
    const missingRepository = makeRecoveryContract(); delete missingRepository.personalRepository;
    const unsafeHandoff = makeRecoveryContract(); unsafeHandoff.stages['0'].handoffPath = '../handoff.md';
    const duplicateReceipt = makeRecoveryContract(); duplicateReceipt.stages['1'].transitionReceiptPath = duplicateReceipt.stages['0'].transitionReceiptPath;
    expectContractIssue(missingRepository, 'INVALID_PERSONAL_REPOSITORY');
    expectContractIssue(unsafeHandoff, 'INVALID_TRANSITION_PATH');
    expectContractIssue(duplicateReceipt, 'DUPLICATE_TRANSITION_RECEIPT');
  });

  it.each([
    ['wrong schema', (contract) => { contract.schema = 'cdt-stage-contract/v0'; }, 'INVALID_SCHEMA'],
    ['missing stage', (contract) => { delete contract.stages['4']; }, 'STAGE_TOPOLOGY_MISMATCH'],
    ['reordered stages', (contract) => { contract.stageOrder = ['0', '2', '1', '3', '4', '5', '6', '7']; }, 'STAGE_TOPOLOGY_MISMATCH'],
    ['wrong dependency', (contract) => { contract.stages['5'].dependencies = ['3']; }, 'INVALID_STAGE_DEPENDENCY'],
    ['stage targeting final base', (contract) => { contract.stages['2'].branch = 'main'; }, 'INVALID_STAGE_BRANCH'],
  ])('rejects malformed topology: %s', (_label, mutate, code) => {
    const contract = makeRecoveryContract();
    mutate(contract);
    expectContractIssue(contract, code);
  });
})

describe('validateContract', () => {

  it.each([
    ['role', 'worker', 'INVALID_MODEL_POLICY'],
    ['model', 'gpt-5.6-terra', 'INVALID_MODEL_POLICY'],
    ['reasoningEffort', 'medium', 'INVALID_MODEL_POLICY'],
    ['fallback', 'allowed', 'INVALID_MODEL_POLICY'],
  ])('rejects model policy drift in %s', (field, value, code) => {
    const contract = makeRecoveryContract();
    contract.modelPolicy[field] = value;
    expectContractIssue(contract, code, `modelPolicy.${field}`);
  });

  it('rejects an incomplete R01-R15 baseline', () => {
    const contract = makeRecoveryContract(); contract.requirements = contract.requirements.slice(1);
    expectContractIssue(contract, 'REQUIREMENT_SET_MISMATCH');
  });

  it('rejects malformed Stage 7 evidence-limit policies without changing earlier stages', () => {
    const contract = makeRecoveryContract();
    contract.stages['7'].evidenceLimitPolicies = [{
        schema: 'cdt-stage-evidence-limitation/v1', stageId: '7', decisionId: 'A7.2',
        evidenceId: 'A7.4', technicalStatus: 'passed',
    }];
    expectContractIssue(contract, 'INVALID_EVIDENCE_LIMITATION');
    delete contract.stages['7'].evidenceLimitPolicies;
    expect(validateContract(contract)).toEqual({ valid: true, issues: [] });
  });

  it('rejects a changed accepted requirement digest', () => {
    const contract = makeRecoveryContract(); contract.requirements[0].acceptanceTextDigest = 'not-a-digest';
    expectContractIssue(contract, 'INVALID_DIGEST', 'requirements.0.acceptanceTextDigest');
  });

  it('requires a complete companion plan digest set', () => {
    const contract = makeRecoveryContract(); contract.approvedPlan.digestSet = contract.approvedPlan.digestSet.slice(0, -1);
    expectContractIssue(contract, 'PLAN_DIGEST_SET_MISMATCH');
  });

  it('rejects requirement stage references outside the frozen topology', () => {
    const contract = makeRecoveryContract(); contract.requirements[0].stages = ['8'];
    expectContractIssue(contract, 'INVALID_REQUIREMENT_STAGE');
  });

  it('rejects malformed amendment records', () => {
    const contract = makeRecoveryContract(); contract.amendments = [{ id: 'AMD-1', proposedChange: 'weaken requirement' }];
    expectContractIssue(contract, 'INVALID_AMENDMENT');
  });
})

describe('validateContract', () => {

  it('keeps Stage 0 workflow approval separate from pending product design', () => {
    const missingGate = makeRecoveryContract();
    missingGate.stages['2'].decisionRefs = [];
    const reusedApproval = makeRecoveryContract();
    reusedApproval.decisionGates[0].userDecisionRef = reusedApproval.approvedPlan.approvalRef;
    const silentlyApproved = makeRecoveryContract();
    silentlyApproved.decisionGates[0].status = 'approved';
    silentlyApproved.decisionGates[0].userDecisionRef = null;
    expect(validateContract(missingGate).issues).toEqual(expect.arrayContaining([expect.objectContaining({ code: 'MISSING_STAGE_DECISION_GATE' })]));
    expect(validateContract(reusedApproval).issues).toEqual(expect.arrayContaining([expect.objectContaining({ code: 'INVALID_DECISION_GATE' })]));
    expect(validateContract(silentlyApproved).issues).toEqual(expect.arrayContaining([expect.objectContaining({ code: 'INVALID_DECISION_GATE' })]));
  });

  it.each([
    ['integration equals final base', (contract) => { contract.repo.finalBase = 'codex/cdt-recovery'; }],
    ['integration is main', (contract) => { contract.repo.integration = 'main'; }],
    ['integration is master', (contract) => { contract.repo.integration = 'master'; }],
    ['unreviewed integration target', (contract) => { contract.repo.integration = 'codex/other'; }],
  ])('rejects unsafe integration topology: %s', (_label, mutate) => {
    const contract = makeRecoveryContract();
    mutate(contract);
    expect(validateContract(contract).issues).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: 'INVALID_INTEGRATION_TARGET' }),
    ]));
  });

  it.each([
    ['missing catalog', contract => { delete contract.pathCatalog }],
    ['duplicate path', contract => { contract.pathCatalog.push({ ...contract.pathCatalog[0] }) }],
    ['unsafe path', contract => { contract.pathCatalog[0].path = '../stage-0/' }],
    ['null row', contract => { contract.pathCatalog[0] = null }],
    ['uncovered owned path', contract => { contract.stages['0'].ownedChanges[0].path = 'outside/' }],
  ])('rejects invalid pathCatalog: %s', (_label, mutate) => {
    const contract = makeRecoveryContract(); mutate(contract); expectContractIssue(contract, 'INVALID_PATH_CATALOG');
  });
})
