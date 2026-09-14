import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { assessDecisionRefs, validateContract, verifyRequirementBaselineSource } from '../../scripts/lib/contract/schema.mjs';
const hash = 'a'.repeat(64); const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '../../../..'); const requirementIds = Array.from({ length: 15 }, (_, index) => `R${String(index + 1).padStart(2, '0')}`); const stageIds = Array.from({ length: 8 }, (_, index) => String(index));
const planPaths = ['docs/plans/2026-09-12-customer-defect-trends-recovery.md', ...['data-and-ui-implementation', 'fresh-session-start', 'plan-quality-review', 'quantitative-implementation',
  'requirements-and-evidence', 'stage-delivery-implementation', 'workflow-hardening', 'worktree-disposition'].map((name) => `docs/plans/customer-defect-trends-recovery/${name}.md`)];
const baselineEntries = requirementIds.map((id) => ({ id, acceptanceText: `Accepted ${id} baseline`, acceptanceTextDigest: createHash('sha256').update(`Accepted ${id} baseline`).digest('hex') }));
const fixtureSourceText = baselineEntries.map(({ id, acceptanceText }) => `| ${id} | source | ${acceptanceText} | 0 |`).join('\n'); const fixtureSourceSha = createHash('sha256').update(fixtureSourceText).digest('hex');
const makeStage = (id) => ({
  milestone: `Stage ${id} milestone`, branch: `codex/cdt-recovery-s${id}`, dependencies: id === '0' ? [] : [String(Number(id) - 1)], workItems: [`S${id}.1`],
  handoffPath: 'docs/handoffs/recovery.md', transitionReceiptPath: `docs/handoffs/evidence/recovery/s${id}/transition-receipt.json`,
  ownedChanges: [{ path: `stage-${id}/`, disposition: 'proposed' }],
  automated: [{ id: `A${id}.1`, argv: ['node', '--test'], cwd: '.', expectedTests: ['contract'], assertions: { exitCode: 0, minimumTests: 1 } }],
  visual: [{ id: `E${id}.1`, urlState: '/', viewport: { width: 1280, height: 720 }, actions: ['open'], expectedVisibleClaims: ['milestone'], artifactKinds: ['png'] }],
  mandatorySourceAttempts: [], decisionRefs: id === '2' ? ['D-NAV-01'] : [], rollback: 'Revert only the stage-owned candidate.',
});
const makeContract = () => ({ schema: 'cdt-stage-contract/v1',
  workstreamId: 'customer-defect-trends-recovery',
  revision: 1,
  approvedPlan: { path: planPaths[0], sha256: hash,
    approvalRef: 'user-message:stage-0', approvalScope: 'stage-0-workflow-only',
    digestSet: planPaths.map((path, index) => ({ path, sha256: path === planPaths[5] ? fixtureSourceSha : index === 0 ? hash : 'b'.repeat(64), disposition: 'existing' })),
  },
  requirementBaseline: { sourcePath: planPaths[5], sourceSha256: fixtureSourceSha, entries: baselineEntries.map((row) => ({ ...row })) },
  requirements: requirementIds.map((id) => ({ id, sourceRef: `requirements.md#${id.toLowerCase()}`,
    acceptanceTextDigest: baselineEntries.find((entry) => entry.id === id).acceptanceTextDigest,
    stages: id === 'R15' ? stageIds : ['0'], disposition: 'accepted',
  })),
  reference: { manifestPath: 'docs/design/reference/manifest.json', sha256: hash },
  repo: { rootIdentity: 'qa-skills', integration: 'codex/cdt-recovery', finalBase: 'main' },
  personalRepository: { rootIdentity: '/Users/test/.agents', stageBranch: 'codex/cdt-stage-workflow-s0',
    integration: 'codex/cdt-stage-workflow', baseCommit: '1'.repeat(40), installedRoot: '/Users/test/.agents',
    ownedPaths: ['skills/implementation-plan/', 'skills/stage-done/'] },
  decisionGates: [{ id: 'D-NAV-01', topic: 'A/B navigation and Statistics retention',
    status: 'pending-user-decision', requiredBeforeStage: '2', userDecisionRef: null, stage0ApprovalApplies: false }],
  pathCatalog: stageIds.map((id) => ({ path: `stage-${id}/`, disposition: 'proposed', purpose: `Stage ${id} owner` })),
  stageOrder: stageIds,
  stages: Object.fromEntries(stageIds.map((id) => [id, makeStage(id)])),
  amendments: [],
  modelPolicy: { role: 'implementer', model: 'gpt-5.6-sol', reasoningEffort: 'high',
    fallback: 'forbidden-without-user-change', userDecisionRef: 'user-message:model-choice', configurationDigest: hash },
});
const expectIssue = (contract, code, path) => expect(validateContract(contract)).toMatchObject({ valid: false,
  issues: expect.arrayContaining([expect.objectContaining(path ? { code, path } : { code })]) });
describe('validateContract', () => {
  it('validates the tracked execution contract and every approved plan digest', () => {
    const contract = JSON.parse(readFileSync(join(repoRoot, 'docs/plans/customer-defect-trends-recovery/execution-contract.json')));
    const digestFile = (path) => createHash('sha256').update(readFileSync(join(repoRoot, path))).digest('hex');
    const actualPlanDigests = contract.approvedPlan.digestSet.map(({ path }) => ({ path, sha256: digestFile(path) }));
    expect(validateContract(contract)).toEqual({ valid: true, issues: [] });
    expect(actualPlanDigests).toEqual(contract.approvedPlan.digestSet.map(({ path, sha256 }) => ({ path, sha256 })));
    expect(digestFile(contract.reference.manifestPath)).toBe(contract.reference.sha256);
    expect(digestFile('.codex/agents/implementer.toml')).toBe(contract.modelPolicy.configurationDigest);
    const sourceText = readFileSync(join(repoRoot, contract.requirementBaseline.sourcePath), 'utf8');
    expect(verifyRequirementBaselineSource({ contract, sourceText })).toEqual({ valid: true, issues: [] });
    const sourceRows = sourceText.split('\n')
      .filter((line) => /^\| R\d{2} \|/.test(line)).map((line) => { const cells = line.split('|'); return { id: cells[1].trim(), acceptanceText: cells[3].trim() }; });
    expect(contract.requirementBaseline.entries.map(({ id, acceptanceText }) => ({ id, acceptanceText }))).toEqual(sourceRows);
  });
  it('accepts the required cdt-stage-contract/v1 topology', () => {
    expect(validateContract(makeContract())).toEqual({ valid: true, issues: [] });
  });
  it('requires a reviewed personal repository declaration and exact transition artifact paths', () => {
    const missingRepository = makeContract(); delete missingRepository.personalRepository;
    const unsafeHandoff = makeContract(); unsafeHandoff.stages['0'].handoffPath = '../handoff.md';
    const duplicateReceipt = makeContract(); duplicateReceipt.stages['1'].transitionReceiptPath = duplicateReceipt.stages['0'].transitionReceiptPath;
    expectIssue(missingRepository, 'INVALID_PERSONAL_REPOSITORY');
    expectIssue(unsafeHandoff, 'INVALID_TRANSITION_PATH');
    expectIssue(duplicateReceipt, 'DUPLICATE_TRANSITION_RECEIPT');
  });
  it.each([
    ['wrong schema', (contract) => { contract.schema = 'cdt-stage-contract/v0'; }, 'INVALID_SCHEMA'],
    ['missing stage', (contract) => { delete contract.stages['4']; }, 'STAGE_TOPOLOGY_MISMATCH'],
    ['reordered stages', (contract) => { contract.stageOrder = ['0', '2', '1', '3', '4', '5', '6', '7']; }, 'STAGE_TOPOLOGY_MISMATCH'],
    ['wrong dependency', (contract) => { contract.stages['5'].dependencies = ['3']; }, 'INVALID_STAGE_DEPENDENCY'],
    ['stage targeting final base', (contract) => { contract.stages['2'].branch = 'main'; }, 'INVALID_STAGE_BRANCH'],
  ])('rejects malformed topology: %s', (_label, mutate, code) => {
    const contract = makeContract();
    mutate(contract);
    expectIssue(contract, code);
  });
  it.each([
    ['role', 'worker', 'INVALID_MODEL_POLICY'],
    ['model', 'gpt-5.6-terra', 'INVALID_MODEL_POLICY'],
    ['reasoningEffort', 'medium', 'INVALID_MODEL_POLICY'],
    ['fallback', 'allowed', 'INVALID_MODEL_POLICY'],
  ])('rejects model policy drift in %s', (field, value, code) => {
    const contract = makeContract();
    contract.modelPolicy[field] = value;
    expectIssue(contract, code, `modelPolicy.${field}`);
  });
  it('rejects an incomplete R01-R15 baseline', () => {
    const contract = makeContract(); contract.requirements = contract.requirements.slice(1);
    expectIssue(contract, 'REQUIREMENT_SET_MISMATCH');
  });
  it('rejects a changed accepted requirement digest', () => {
    const contract = makeContract(); contract.requirements[0].acceptanceTextDigest = 'not-a-digest';
    expectIssue(contract, 'INVALID_DIGEST', 'requirements.0.acceptanceTextDigest');
  });
  it('requires a complete companion plan digest set', () => {
    const contract = makeContract(); contract.approvedPlan.digestSet = contract.approvedPlan.digestSet.slice(0, -1);
    expectIssue(contract, 'PLAN_DIGEST_SET_MISMATCH');
  });
  it('rejects requirement stage references outside the frozen topology', () => {
    const contract = makeContract(); contract.requirements[0].stages = ['8'];
    expectIssue(contract, 'INVALID_REQUIREMENT_STAGE');
  });
  it('rejects malformed amendment records', () => {
    const contract = makeContract(); contract.amendments = [{ id: 'AMD-1', proposedChange: 'weaken requirement' }];
    expectIssue(contract, 'INVALID_AMENDMENT');
  });
  it('keeps Stage 0 workflow approval separate from pending product design', () => {
    const missingGate = makeContract();
    missingGate.stages['2'].decisionRefs = [];
    const reusedApproval = makeContract();
    reusedApproval.decisionGates[0].userDecisionRef = reusedApproval.approvedPlan.approvalRef;
    const silentlyApproved = makeContract();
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
    const contract = makeContract();
    mutate(contract);
    expect(validateContract(contract).issues).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: 'INVALID_INTEGRATION_TARGET' }),
    ]));
  });
  it('accepts an approved amendment bound to requirement digest and contract revision', () => {
    const contract = makeContract();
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
    const wrongDigest = makeContract();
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
    const contract = makeContract(); contract.requirements.find(({ id }) => id === 'R11').acceptanceTextDigest = 'c'.repeat(64);
    expectIssue(contract, 'REQUIREMENT_BASELINE_MISMATCH');
  });
  it('rejects a self-consistent alternate R11 contract against injected source text', () => {
    const contract = makeContract();
    const baseline = contract.requirementBaseline.entries.find(({ id }) => id === 'R11');
    baseline.acceptanceText = 'Alternate R11 acceptance';
    baseline.acceptanceTextDigest = createHash('sha256').update(baseline.acceptanceText).digest('hex');
    contract.requirements.find(({ id }) => id === 'R11').acceptanceTextDigest = baseline.acceptanceTextDigest;
    expect(verifyRequirementBaselineSource({ contract, sourceText: fixtureSourceText })).toMatchObject({ valid: false,
      issues: expect.arrayContaining([expect.objectContaining({ code: 'REQUIREMENT_SOURCE_BASELINE_MISMATCH', path: 'requirementBaseline.entries.R11' })]) });
    expect(verifyRequirementBaselineSource({ contract: makeContract(), sourceText: `${fixtureSourceText}\n` }).issues).toEqual(expect.arrayContaining([expect.objectContaining({ code: 'REQUIREMENT_SOURCE_DIGEST_MISMATCH' })]));
  });
  it('rejects duplicate/conflicting gates and requires exactly one Stage 2 reference', () => {
    const duplicate = makeContract();
    duplicate.decisionGates.push({ ...duplicate.decisionGates[0], status: 'approved', userDecisionRef: 'user-message:new-design-approval' });
    const repeatedRef = makeContract();
    repeatedRef.stages['2'].decisionRefs.push('D-NAV-01');
    expectIssue(duplicate, 'DUPLICATE_DECISION_GATE');
    expectIssue(repeatedRef, 'MISSING_STAGE_DECISION_GATE');
  });
  it('exposes the Stage 2 decision-readiness seam without treating pending as approved', () => {
    const contract = makeContract();
    expect(assessDecisionRefs({ contract, stageId: '2' })).toMatchObject({ ready: false, issues: [expect.objectContaining({ code: 'PENDING_DECISION_GATE' })] });
    contract.decisionGates[0] = { ...contract.decisionGates[0], status: 'approved', userDecisionRef: 'user-message:new-design-approval' };
    expect(assessDecisionRefs({ contract, stageId: '2' })).toEqual({ ready: true, issues: [] });
  });
  it('rejects final-base drift from the reviewed topology', () => {
    const contract = makeContract(); contract.repo.finalBase = 'release';
    expectIssue(contract, 'INVALID_FINAL_BASE');
  });
  it.each([
    ['missing catalog', contract => { delete contract.pathCatalog }],
    ['duplicate path', contract => { contract.pathCatalog.push({ ...contract.pathCatalog[0] }) }],
    ['unsafe path', contract => { contract.pathCatalog[0].path = '../stage-0/' }],
    ['null row', contract => { contract.pathCatalog[0] = null }],
    ['uncovered owned path', contract => { contract.stages['0'].ownedChanges[0].path = 'outside/' }],
  ])('rejects invalid pathCatalog: %s', (_label, mutate) => {
    const contract = makeContract(); mutate(contract); expectIssue(contract, 'INVALID_PATH_CATALOG');
  });
});
