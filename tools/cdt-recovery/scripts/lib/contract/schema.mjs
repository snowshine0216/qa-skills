import { createHash } from 'node:crypto'; import { validatePersonalRepositoryDeclaration } from '../evidence/installation.mjs'; import { validateEvidenceLimitPolicies } from '../evidence/evidenceLimitations.mjs';
const HASH = /^[a-f0-9]{64}$/; const REQUIRED_REQUIREMENTS = Array.from({ length: 15 }, (_, index) => `R${String(index + 1).padStart(2, '0')}`);
const REQUIRED_STAGES = Array.from({ length: 8 }, (_, index) => String(index));
const REQUIRED_PLAN_PATHS = ['docs/plans/2026-09-12-customer-defect-trends-recovery.md', ...['data-and-ui-implementation', 'fresh-session-start', 'plan-quality-review', 'quantitative-implementation', 'requirements-and-evidence', 'stage-delivery-implementation', 'workflow-hardening', 'worktree-disposition'].map((name) => `docs/plans/customer-defect-trends-recovery/${name}.md`)];
const PATH_DISPOSITIONS = new Set(['existing', 'proposed', 'historical']);
const REVIEWED_INTEGRATION = 'codex/cdt-recovery'; const PROTECTED_BRANCHES = new Set(['main', 'master']);
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = (value) => typeof value === 'string' && value.trim().length > 0;
const isSafePath = (value) => isText(value) && value !== '.' && !value.startsWith('/') && !value.startsWith('./') && !value.includes('//') && !value.includes('\\') && !value.includes(':') && !value.split('/').includes('..');
const same = (left, right) => JSON.stringify(left) === JSON.stringify(right);
const digest = (value) => createHash('sha256').update(value).digest('hex');
const problem = (code, path, expected, actual) => ({ code, path, expected, actual });
const requireText = (issues, value, path) => isText(value) ? issues : [...issues, problem('MISSING_FIELD', path, 'non-empty string', value)]; const requireHash = (issues, value, path) => HASH.test(value ?? '') ? issues : [...issues, problem('INVALID_DIGEST', path, '64 lowercase hex characters', value)];
const metadataOnlyIssues = (value, path) => value === undefined || (Array.isArray(value) && value.length > 0 && value.every(isSafePath) && new Set(value).size === value.length) ? [] : [problem('INVALID_METADATA_ONLY_CHANGES', path, 'unique nonempty safe exact paths', value)];
const validateApprovedPlan = (approvedPlan) => {
  if (!isObject(approvedPlan)) return [problem('MISSING_FIELD', 'approvedPlan', 'object', approvedPlan)];
  const basics = requireHash(requireText(requireText([], approvedPlan.path, 'approvedPlan.path'), approvedPlan.approvalRef, 'approvedPlan.approvalRef'), approvedPlan.sha256, 'approvedPlan.sha256');
  const scopeIssues = approvedPlan.approvalScope === 'stage-0-workflow-only' ? [] : [problem('INVALID_APPROVAL_SCOPE', 'approvedPlan.approvalScope', 'stage-0-workflow-only', approvedPlan.approvalScope)];
  const rows = approvedPlan.digestSet;
  if (!Array.isArray(rows) || rows.length === 0) return [...basics, ...scopeIssues, problem('PLAN_DIGEST_SET_MISMATCH', 'approvedPlan.digestSet', 'non-empty digest set', rows)];
  const paths = rows.map((row) => row?.path);
  const rowIssues = rows.flatMap((row, index) => [...requireText([], row?.path, `approvedPlan.digestSet.${index}.path`),
    ...requireHash([], row?.sha256, `approvedPlan.digestSet.${index}.sha256`),
    ...(PATH_DISPOSITIONS.has(row?.disposition) ? [] : [problem('INVALID_PATH_DISPOSITION', `approvedPlan.digestSet.${index}.disposition`, [...PATH_DISPOSITIONS], row?.disposition)])]);
  const main = rows.find((row) => row?.path === approvedPlan.path);
  const duplicate = new Set(paths).size !== paths.length;
  const complete = same(paths.slice().sort(), REQUIRED_PLAN_PATHS.slice().sort());
  const setIssues = main?.sha256 === approvedPlan.sha256 && !duplicate && complete ? [] : [problem('PLAN_DIGEST_SET_MISMATCH', 'approvedPlan.digestSet', 'unique set containing approvedPlan path and digest', rows)];
  return [...basics, ...scopeIssues, ...rowIssues, ...setIssues];
}; const validateRequirements = (requirements) => {
  if (!Array.isArray(requirements)) return [problem('REQUIREMENT_SET_MISMATCH', 'requirements', REQUIRED_REQUIREMENTS, requirements)];
  const ids = requirements.map((row) => row?.id);
  const setIssues = same(ids.slice().sort(), REQUIRED_REQUIREMENTS) ? [] : [problem('REQUIREMENT_SET_MISMATCH', 'requirements', REQUIRED_REQUIREMENTS, ids)];
  return requirements.reduce((issues, row, index) => [
    ...issues,
    ...requireText([], row?.sourceRef, `requirements.${index}.sourceRef`),
    ...requireHash([], row?.acceptanceTextDigest, `requirements.${index}.acceptanceTextDigest`),
    ...(!Array.isArray(row?.stages) || row.stages.length === 0 ? [problem('MISSING_FIELD', `requirements.${index}.stages`, 'non-empty array', row?.stages)] : []),
    ...(Array.isArray(row?.stages) && row.stages.every((stage) => REQUIRED_STAGES.includes(stage)) ? [] : [problem('INVALID_REQUIREMENT_STAGE', `requirements.${index}.stages`, REQUIRED_STAGES, row?.stages)]),
    ...(row?.disposition === 'accepted' ? [] : [problem('INVALID_REQUIREMENT_DISPOSITION', `requirements.${index}.disposition`, 'accepted', row?.disposition)]),
  ], setIssues);
}; const validateAutomated = (rows, stageId) => !Array.isArray(rows) || rows.length === 0 ? [problem('MISSING_FIELD', `stages.${stageId}.automated`, 'non-empty array', rows)]
  : rows.flatMap((row, index) => {
    const path = `stages.${stageId}.automated.${index}`;
    return [...requireText([], row?.id, `${path}.id`),
      ...(!Array.isArray(row?.argv) || row.argv.length === 0 || row.argv.some((arg) => !isText(arg)) ? [problem('INVALID_COMMAND', `${path}.argv`, 'non-empty argv', row?.argv)] : []),
      ...requireText([], row?.cwd, `${path}.cwd`),
      ...(!Array.isArray(row?.expectedTests) || row.expectedTests.length === 0 ? [problem('MISSING_FIELD', `${path}.expectedTests`, 'non-empty array', row?.expectedTests)] : []),
      ...(row?.assertions?.exitCode === 0 && Number.isInteger(row?.assertions?.minimumTests) && row.assertions.minimumTests > 0 ? [] : [problem('INVALID_TEST_ASSERTION', `${path}.assertions`, 'exitCode 0 and minimumTests > 0', row?.assertions)])];
  }); const validateVisual = (rows, stageId) => !Array.isArray(rows) || rows.length === 0 ? [problem('MISSING_FIELD', `stages.${stageId}.visual`, 'non-empty array', rows)]
  : rows.flatMap((row, index) => {
    const path = `stages.${stageId}.visual.${index}`;
    const viewport = row?.viewport;
    return [...requireText([], row?.id, `${path}.id`),
      ...requireText([], row?.urlState, `${path}.urlState`),
      ...(!isObject(viewport) || !Number.isInteger(viewport.width) || !Number.isInteger(viewport.height) ? [problem('INVALID_VIEWPORT', `${path}.viewport`, 'integer width and height', viewport)] : []),
      ...(!Array.isArray(row?.actions) || row.actions.length === 0 ? [problem('MISSING_FIELD', `${path}.actions`, 'non-empty array', row?.actions)] : []),
      ...(!Array.isArray(row?.expectedVisibleClaims) || row.expectedVisibleClaims.length === 0 ? [problem('MISSING_FIELD', `${path}.expectedVisibleClaims`, 'non-empty array', row?.expectedVisibleClaims)] : []),
      ...(!Array.isArray(row?.artifactKinds) || row.artifactKinds.length === 0 ? [problem('MISSING_FIELD', `${path}.artifactKinds`, 'non-empty array', row?.artifactKinds)] : [])];
  }); const validateStage = (stage, id, integration, finalBase) => {
  if (!isObject(stage)) return [problem('STAGE_TOPOLOGY_MISMATCH', `stages.${id}`, 'stage object', stage)];
  const expectedDependencies = id === '0' ? [] : [String(Number(id) - 1)];
  const expectedBranch = `${integration}-s${id}`;
  return [...requireText([], stage.milestone, `stages.${id}.milestone`),
    ...(!isSafePath(stage.handoffPath) ? [problem('INVALID_TRANSITION_PATH', `stages.${id}.handoffPath`, 'safe exact path', stage.handoffPath)] : []),
    ...(!isSafePath(stage.transitionReceiptPath) ? [problem('INVALID_TRANSITION_PATH', `stages.${id}.transitionReceiptPath`, 'safe exact path', stage.transitionReceiptPath)] : []),
    ...(stage.branch === expectedBranch && stage.branch !== finalBase ? [] : [problem('INVALID_STAGE_BRANCH', `stages.${id}.branch`, expectedBranch, stage.branch)]),
    ...(same(stage.dependencies, expectedDependencies) ? [] : [problem('INVALID_STAGE_DEPENDENCY', `stages.${id}.dependencies`, expectedDependencies, stage.dependencies)]),
    ...(!Array.isArray(stage.workItems) || stage.workItems.length === 0 ? [problem('MISSING_FIELD', `stages.${id}.workItems`, 'non-empty array', stage.workItems)] : []),
    ...(!Array.isArray(stage.ownedChanges) || stage.ownedChanges.length === 0 ? [problem('MISSING_FIELD', `stages.${id}.ownedChanges`, 'non-empty array', stage.ownedChanges)] : stage.ownedChanges.flatMap((row, index) => PATH_DISPOSITIONS.has(row?.disposition) && isText(row?.path) ? [] : [problem('INVALID_PATH_DISPOSITION', `stages.${id}.ownedChanges.${index}`, 'path plus existing/proposed/historical', row)])),
    ...validateAutomated(stage.automated, id),
    ...validateEvidenceLimitPolicies(stage.evidenceLimitPolicies, id),
    ...validateVisual(stage.visual, id),
    ...(!Array.isArray(stage.mandatorySourceAttempts) ? [problem('MISSING_FIELD', `stages.${id}.mandatorySourceAttempts`, 'array', stage.mandatorySourceAttempts)] : []),
    ...(!Array.isArray(stage.decisionRefs) ? [problem('MISSING_FIELD', `stages.${id}.decisionRefs`, 'array', stage.decisionRefs)] : []),
    ...metadataOnlyIssues(stage.metadataOnlyChanges, `stages.${id}.metadataOnlyChanges`),
    ...requireText([], stage.rollback, `stages.${id}.rollback`)];
};
const validateTopology = (contract) => {
  const orderIssues = same(contract.stageOrder, REQUIRED_STAGES) && isObject(contract.stages) && same(Object.keys(contract.stages).sort(), REQUIRED_STAGES) ? [] : [problem('STAGE_TOPOLOGY_MISMATCH', 'stageOrder', REQUIRED_STAGES, contract.stageOrder)];
  if (!isObject(contract.stages)) return orderIssues;
  const paths = REQUIRED_STAGES.map((id) => contract.stages[id]?.transitionReceiptPath);
  const duplicate = new Set(paths).size === paths.length ? [] : [problem('DUPLICATE_TRANSITION_RECEIPT', 'stages.*.transitionReceiptPath', 'unique paths', paths)];
  return [...orderIssues, ...duplicate, ...REQUIRED_STAGES.flatMap((id) => validateStage(contract.stages[id], id, contract.repo?.integration, contract.repo?.finalBase))];
};
const validatePathCatalog = (contract) => {
  const rows = contract.pathCatalog; if (!Array.isArray(rows) || rows.length === 0) return [problem('INVALID_PATH_CATALOG', 'pathCatalog', 'non-empty array', rows)];
  const paths = rows.map((row) => row?.path); const rowsValid = rows.every((row) => isObject(row) && isSafePath(row.path) && PATH_DISPOSITIONS.has(row.disposition) && isText(row.purpose));
  const owned = isObject(contract.stages) ? Object.values(contract.stages).flatMap((stage) => Array.isArray(stage?.ownedChanges) ? stage.ownedChanges : []) : []; const covered = owned.every((entry) => rows.some((row) => isSafePath(row?.path) && (entry?.path === row.path || (row.path.endsWith('/') && entry?.path?.startsWith(row.path)))));
  return rowsValid && new Set(paths).size === paths.length && covered ? [] : [problem('INVALID_PATH_CATALOG', 'pathCatalog', 'unique safe reviewed roots covering every stage-owned path', rows)];
};
const validateModelPolicy = (policy) => {
  const expected = { role: 'implementer', model: 'gpt-5.6-sol', reasoningEffort: 'high', fallback: 'forbidden-without-user-change' };
  if (!isObject(policy)) return [problem('INVALID_MODEL_POLICY', 'modelPolicy', expected, policy)];
  const identity = Object.entries(expected).flatMap(([field, value]) => policy[field] === value ? [] : [problem('INVALID_MODEL_POLICY', `modelPolicy.${field}`, value, policy[field])]);
  return [...identity, ...requireText([], policy.userDecisionRef, 'modelPolicy.userDecisionRef'), ...requireHash([], policy.configurationDigest, 'modelPolicy.configurationDigest')];
};
const validateAmendments = (amendments, baselineEntries, revision, workflowApprovalRef) => {
  if (!Array.isArray(amendments)) return [problem('MISSING_FIELD', 'amendments', 'array', amendments)];
  return amendments.flatMap((row, index) => {
    const baseline = Array.isArray(baselineEntries) ? baselineEntries.find((entry) => entry?.id === row?.requirementId) : null; const pending = row?.decisionStatus === 'pending';
    const decided = ['approved', 'rejected'].includes(row?.decisionStatus);
    const valid = isText(row?.id)
      && baseline
      && row.originalRequirement === baseline.acceptanceText
      && row.originalAcceptanceTextDigest === baseline.acceptanceTextDigest
      && row.contractRevision === revision
      && isText(row?.proposedChange)
      && isText(row?.proposedAcceptanceText)
      && row.proposedAcceptanceTextDigest === digest(row.proposedAcceptanceText)
      && isText(row?.reason)
      && Array.isArray(row?.evidenceRefs)
      && row.evidenceRefs.length > 0
      && row.evidenceRefs.every(isText)
      && ((pending && row.userDecisionRef === null)
        || (decided && isText(row.userDecisionRef) && row.userDecisionRef !== workflowApprovalRef));
    return valid ? [] : [problem('INVALID_AMENDMENT', `amendments.${index}`, 'complete amendment record', row)];
  });
};
const validateRepo = (repo) => {
  const basics = [...requireText([], repo?.rootIdentity, 'repo.rootIdentity'),
    ...requireText([], repo?.integration, 'repo.integration'),
    ...requireText([], repo?.finalBase, 'repo.finalBase')];
  const valid = repo?.integration === REVIEWED_INTEGRATION && repo.integration !== repo.finalBase && !PROTECTED_BRANCHES.has(repo.integration);
  return [...basics,
    ...(valid ? [] : [problem('INVALID_INTEGRATION_TARGET', 'repo.integration', REVIEWED_INTEGRATION, repo?.integration)]),
    ...(repo?.finalBase === 'main' ? [] : [problem('INVALID_FINAL_BASE', 'repo.finalBase', 'main', repo?.finalBase)])];
};
const validateDecisionGates = (contract) => {
  const gates = contract.decisionGates;
  const matching = Array.isArray(gates) ? gates.filter((gate) => gate?.id === 'D-NAV-01') : [];
  const gate = matching[0];
  const ids = Array.isArray(gates) ? gates.map((item) => item?.id) : [];
  const stageRefs = contract.stages?.['2']?.decisionRefs;
  const decisionRefValid = gate?.status === 'pending-user-decision' ? gate.userDecisionRef === null : ['approved', 'rejected'].includes(gate?.status) && isText(gate.userDecisionRef) && gate.userDecisionRef !== contract.approvedPlan?.approvalRef;
  const gateValid = isText(gate?.topic) && gate.requiredBeforeStage === '2' && gate.stage0ApprovalApplies === false && decisionRefValid;
  return [...(new Set(ids).size === ids.length && matching.length === 1 ? [] : [problem('DUPLICATE_DECISION_GATE', 'decisionGates', 'unique IDs and one D-NAV-01', ids)]),
    ...(gateValid ? [] : [problem('INVALID_DECISION_GATE', 'decisionGates.D-NAV-01', 'pending or separately decided Stage 2 gate', gate)]),
    ...(same(stageRefs, ['D-NAV-01']) ? [] : [problem('MISSING_STAGE_DECISION_GATE', 'stages.2.decisionRefs', ['D-NAV-01'], stageRefs)])];
};
const validateRequirementBaseline = (contract) => {
  const baseline = contract.requirementBaseline;
  if (!isObject(baseline) || !Array.isArray(baseline.entries)) return [problem('INVALID_REQUIREMENT_BASELINE', 'requirementBaseline', 'source-derived R01-R15 baseline', baseline)];
  const source = contract.approvedPlan?.digestSet?.find((row) => row?.path === baseline.sourcePath); const ids = baseline.entries.map((row) => row?.id);
  const sourceValid = baseline.sourcePath === REQUIRED_PLAN_PATHS[5] && source?.sha256 === baseline.sourceSha256;
  const entryIssues = baseline.entries.flatMap((row, index) => isText(row?.acceptanceText) && HASH.test(row?.acceptanceTextDigest ?? '') && digest(row.acceptanceText) === row.acceptanceTextDigest ? [] : [problem('INVALID_REQUIREMENT_BASELINE', `requirementBaseline.entries.${index}`, 'text with matching digest', row)]);
  const requirementIssues = (Array.isArray(contract.requirements) ? contract.requirements : []).flatMap((row) => {
    const frozen = baseline.entries.find((entry) => entry?.id === row?.id);
    const approved = Array.isArray(contract.amendments) && contract.amendments.some((item) => item?.requirementId === row?.id && item.decisionStatus === 'approved' && item.proposedAcceptanceTextDigest === row?.acceptanceTextDigest);
    return frozen && (row.acceptanceTextDigest === frozen.acceptanceTextDigest || approved)
      ? [] : [problem('REQUIREMENT_BASELINE_MISMATCH', `requirements.${row?.id}`, frozen?.acceptanceTextDigest, row?.acceptanceTextDigest)];
  });
  const setIssues = same(ids.slice().sort(), REQUIRED_REQUIREMENTS) && sourceValid ? [] : [problem('INVALID_REQUIREMENT_BASELINE', 'requirementBaseline', { ids: REQUIRED_REQUIREMENTS, sourcePath: REQUIRED_PLAN_PATHS[5] }, baseline)];
  return [...setIssues, ...entryIssues, ...requirementIssues];
};
const deriveRequirementBaseline = (sourceText) => typeof sourceText === 'string' ? sourceText.split(/\r?\n/).flatMap((line) => {
  const cells = line.split('|');
  const [id, acceptanceText] = [cells[1]?.trim(), cells[3]?.trim()];
  return /^\|\s*R\d{2}\s*\|/.test(line) && isText(acceptanceText) ? [{ id, acceptanceText, acceptanceTextDigest: digest(acceptanceText) }] : [];
}) : [];
export const verifyRequirementBaselineSource = ({ contract, sourceText }) => {
  const actualSourceSha = typeof sourceText === 'string' ? digest(sourceText) : null; const expectedSourceSha = contract?.requirementBaseline?.sourceSha256;
  const derived = deriveRequirementBaseline(sourceText); const declared = Array.isArray(contract?.requirementBaseline?.entries) ? contract.requirementBaseline.entries : [];
  const sourceIssues = actualSourceSha === expectedSourceSha ? [] : [problem('REQUIREMENT_SOURCE_DIGEST_MISMATCH', 'requirementBaseline.sourceSha256', expectedSourceSha, actualSourceSha)];
  const setIssues = same(derived.map(({ id }) => id).sort(), REQUIRED_REQUIREMENTS) && same(declared.map((row) => row?.id).sort(), REQUIRED_REQUIREMENTS) ? [] : [problem('REQUIREMENT_SOURCE_BASELINE_MISMATCH', 'requirementBaseline.entries', REQUIRED_REQUIREMENTS, declared.map((row) => row?.id))];
  const entryIssues = derived.flatMap((expected) => {
    const actual = declared.find((row) => row?.id === expected.id);
    return same(actual && { id: actual.id, acceptanceText: actual.acceptanceText, acceptanceTextDigest: actual.acceptanceTextDigest }, expected) ? [] : [problem('REQUIREMENT_SOURCE_BASELINE_MISMATCH', `requirementBaseline.entries.${expected.id}`, expected, actual)];
  });
  const issues = [...sourceIssues, ...setIssues, ...entryIssues]; return { valid: issues.length === 0, issues };
};
export const assessDecisionRefs = ({ contract, stageId }) => {
  const refs = contract?.stages?.[stageId]?.decisionRefs; if (!Array.isArray(refs)) return { ready: false, issues: [problem('MISSING_STAGE_DECISION_GATE', `stages.${stageId}.decisionRefs`, 'array', refs)] };
  const issues = refs.flatMap((id) => {
    const matches = Array.isArray(contract.decisionGates) ? contract.decisionGates.filter((gate) => gate?.id === id) : []; const gate = matches[0];
    const ready = matches.length === 1 && gate.status === 'approved' && isText(gate.userDecisionRef) && gate.userDecisionRef !== contract.approvedPlan?.approvalRef;
    return ready ? [] : [problem('PENDING_DECISION_GATE', `stages.${stageId}.decisionRefs.${id}`, 'separately approved gate', gate)];
  });
  return { ready: issues.length === 0, issues };
};
export const validateContract = (contract) => {
  if (!isObject(contract)) return { valid: false, issues: [problem('INVALID_CONTRACT', '$', 'object', contract)] }; const issues = [
    ...(contract.schema === 'cdt-stage-contract/v1' ? [] : [problem('INVALID_SCHEMA', 'schema', 'cdt-stage-contract/v1', contract.schema)]),
    ...requireText([], contract.workstreamId, 'workstreamId'),
    ...(!Number.isInteger(contract.revision) || contract.revision < 1 ? [problem('MISSING_FIELD', 'revision', 'positive integer', contract.revision)] : []),
    ...validateApprovedPlan(contract.approvedPlan),
    ...validateRequirements(contract.requirements),
    ...validateRequirementBaseline(contract),
    ...requireText([], contract.reference?.manifestPath, 'reference.manifestPath'),
    ...requireHash([], contract.reference?.sha256, 'reference.sha256'),
    ...validateRepo(contract.repo),
    ...validatePersonalRepositoryDeclaration(contract.personalRepository).issues,
    ...validateTopology(contract),
    ...validatePathCatalog(contract),
    ...validateDecisionGates(contract),
    ...validateAmendments(contract.amendments, contract.requirementBaseline?.entries, contract.revision, contract.approvedPlan?.approvalRef),
    ...validateModelPolicy(contract.modelPolicy),
  ];
  return { valid: issues.length === 0, issues };
};
