import { createHash } from 'node:crypto'; import { posix } from 'node:path'; import { classifyOwnership } from '../git/inventory.mjs'; import { validateAcceptedEvidenceLimitations } from './evidenceLimitations.mjs'
const HASH = /^[a-f0-9]{64}$/; const BLOB = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/; const FILE_MODES = new Set(['100644', '100755', '120000', null]); const MODES = new Set(['live', 'candidate-isolated'])
const NODE_LABELS = ['Customer issue', 'Introducing change', 'Affected artifact', 'Applicable tests', 'Investigation', 'Learning action']; const DISPATCH_FIELDS = ['schema', 'workstreamId', 'contractRevision', 'stageId', 'milestone', 'branch', 'integration', 'rootSessionId', 'sessionIdentityAssurance', 'freshSessionUserRef', 'sessionObservabilityLimit', 'handoffPath', 'transitionReceiptPath', 'personalRepository', 'requirementIds', 'ownedChanges', 'automated', 'visual', 'approvedPlan', 'reference', 'model', 'modelStatus', 'bounded', 'nextStageAllowed', 'predecessor', 'workItemIds', 'workItems', 'redTests', 'greenChanges', 'requiredEvidence', 'rollbacks', 'dependencies', 'ownedPaths', 'protectedForeignPaths', 'nonGoals', 'implementationPlan', 'implementationPlanSha256', 'readinessResult', 'planReviews', 'planApproval', 'contractSha256', 'closureGateHook', 'packetDigest']
const TRANSITION_FIELDS = new Set(['rootSessionId', 'sessionIdentityAssurance', 'freshSessionUserRef', 'sessionObservabilityLimit', 'handoffPath', 'transitionReceiptPath']); const digest = bytes => createHash('sha256').update(bytes).digest('hex'); const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const same = (left, right) => JSON.stringify(left) === JSON.stringify(right); const byPathBytes = (left, right) => Buffer.compare(Buffer.from(left.path), Buffer.from(right.path)); const canonicalRows = rows => [...rows].sort(byPathBytes)
const nonEmpty = value => Array.isArray(value) && value.length > 0; const uniqueText = value => Array.isArray(value) && value.every(item => typeof item === 'string' && item.length > 0) && new Set(value).size === value.length
const safePath = value => typeof value === 'string' && value.length > 0 && !posix.isAbsolute(value) && !value.includes('\\') && !value.split('/').includes('..') && posix.normalize(value) === value
const issue = (code, receipt, expected, actual) => ({ code, requirementId: receipt?.requirementIds?.[0] ?? null, evidenceId: receipt?.evidenceId ?? null, expected, actual })
const bindingIssues = (expected, receipt, lineage) => lineage?.schema === 'cdt-evidence-lineage-result/v2' && lineage.valid
  ? [] : same(receipt?.bindings, expected)
  ? [] : [issue('STALE_EVIDENCE_BINDING', receipt, expected, receipt?.bindings)]
const readBytes = (reader, path) => { try { return reader(path) } catch { return null } }
const dispatchIssue = (code, expected, actual) => ({ code, requirementId: 'R15', evidenceId: 'dispatch-bindings', expected, actual })
const dispatchModel = (policy, model) => ({ requested: { role: policy?.role, model: policy?.model, reasoningEffort: policy?.reasoningEffort },
  configured: model?.configured, loaded: model?.loaded, resolved: model?.resolved ?? null, fallback: policy?.fallback,
  configurationDigest: policy?.configurationDigest, status: model?.resolved ? 'runtime resolution verified' : 'configuration verified; runtime resolution unobservable' })
const exactKeys = (value, fields) => isObject(value) && same(Object.keys(value).sort(), [...fields].sort())
const itemProjectionValid = value => {
  const ids = value.workItemIds; const projections = ['redTests', 'greenChanges', 'requiredEvidence', 'rollbacks', 'dependencies']
  return uniqueText(ids) && Array.isArray(value.workItems) && same(value.workItems.map(row => row?.id), ids)
    && projections.every(field => Array.isArray(value[field]) && same(value[field].map(row => row?.workItemId), ids))
}
export const validateDispatchBindings = ({ contract, stage, receipts, repository, model }) => {
  const value = receipts?.dispatchBindings; const repositoryBinding = repository?.binding ?? {}
  const v2 = receipts?.evidenceLineage?.schema === 'cdt-evidence-lineage/v2'
  const typedTransition = typeof stage?.handoffPath === 'string' && typeof stage?.transitionReceiptPath === 'string'; const fields = [...DISPATCH_FIELDS, ...(v2 ? ['evidenceLineage'] : []), ...(stage?.metadataOnlyChanges ? ['metadataOnlyChanges'] : [])]
    .filter(field => (field !== 'personalRepository' || contract?.personalRepository) && (!TRANSITION_FIELDS.has(field) || typedTransition))
  if (!exactKeys(value, fields)) return { valid: false, issues: [dispatchIssue('INVALID_DISPATCH_BINDINGS', fields, value)] }
  const expectedRequirements = (contract?.requirements ?? []).filter(row => row.stages?.includes(String(stage?.id))).map(row => row.id)
  const pathsValid = [value.ownedPaths, value.protectedForeignPaths].every(rows => uniqueText(rows) && rows.every(safePath))
  const coreValid = value.schema === 'cdt-stage-dispatch/v1' && value.stageId === String(stage?.id) && value.workstreamId === contract?.workstreamId
    && value.contractRevision === contract?.revision && value.milestone === stage?.milestone && value.branch === stage?.branch
    && value.integration === contract?.repo?.integration && same(value.personalRepository, contract?.personalRepository)
    && same(value.metadataOnlyChanges, stage?.metadataOnlyChanges)
    && same(value.requirementIds, expectedRequirements) && (!v2 || same(value.evidenceLineage, receipts.evidenceLineage))
    && same(value.ownedChanges, stage?.ownedChanges) && same(value.automated, stage?.automated) && same(value.visual, stage?.visual)
  const sourcesValid = value.approvedPlan?.path === contract?.approvedPlan?.path && same(value.approvedPlan?.digestSet, repositoryBinding.planDigestSet)
    && value.reference?.path === contract?.reference?.manifestPath && value.reference?.sha256 === repositoryBinding.referenceDigest
  const modelValid = same(value.model, dispatchModel(contract?.modelPolicy, model)) && value.modelStatus === value.model.status
  const packetValid = HASH.test(value.packetDigest ?? '') && value.packetDigest === receipts?.packetDigest
  const issues = [
    ...(!coreValid ? [dispatchIssue('DISPATCH_BINDING_MISMATCH', 'current contract and stage', value)] : []),
    ...(!sourcesValid ? [dispatchIssue('DISPATCH_SOURCE_MISMATCH', repositoryBinding, { approvedPlan: value.approvedPlan, reference: value.reference })] : []),
    ...(!itemProjectionValid(value) || !pathsValid ? [dispatchIssue('INVALID_DISPATCH_PROJECTION', 'unique IDs and safe exact projections', value)] : []),
    ...(!modelValid ? [dispatchIssue('DISPATCH_MODEL_MISMATCH', dispatchModel(contract?.modelPolicy, model), value.model)] : []),
    ...(!packetValid ? [dispatchIssue('DISPATCH_PACKET_DIGEST_MISMATCH', receipts?.packetDigest, value.packetDigest)] : []),
  ]
  return { valid: issues.length === 0, issues }
}
const artifactResult = (receipt, artifact, readArtifact) => {
  if (!isObject(artifact)) return { bytes: null, issues: [issue('INVALID_ARTIFACT_ROW', receipt, 'artifact object', artifact)] }
  if (!safePath(artifact.path)) return { bytes: null, issues: [issue('UNSAFE_ARTIFACT_PATH', receipt, 'safe relative path', artifact.path)] }
  if (!HASH.test(artifact.sha256 ?? '')) return { bytes: null, issues: [issue('ARTIFACT_DIGEST_MISSING', receipt, 'SHA-256', artifact.sha256)] }
  const bytes = readBytes(readArtifact, artifact.path)
  if (bytes === null || bytes === undefined) return { bytes: null, issues: [issue('ARTIFACT_BYTES_MISSING', receipt, artifact.path, null)] }
  const actual = digest(bytes)
  return actual === artifact.sha256 ? { bytes, issues: [] }
    : { bytes: null, issues: [issue('ARTIFACT_DIGEST_MISMATCH', receipt, artifact.sha256, actual)] }
}
const parseReport = (receipt, readArtifact) => {
  const artifact = artifactResult(receipt, receipt?.reportArtifact, readArtifact)
  if (artifact.issues.length > 0) return { report: null, issues: artifact.issues }
  try {
    const report = JSON.parse(Buffer.from(artifact.bytes).toString('utf8'))
    return isObject(report) ? { report, issues: [] }
      : { report: null, issues: [issue('INVALID_TEST_REPORT', receipt, 'report object', report)] }
  } catch (error) {
    return { report: null, issues: [issue('INVALID_TEST_REPORT', receipt, 'JSON report bytes', error?.message ?? String(error))] }
  }
}
const reportShapeIssues = (receipt, report) => {
  if (report?.schema !== 'cdt-test-report/v1') return [issue('INVALID_TEST_REPORT', receipt, 'cdt-test-report/v1', report)]
  const arrays = ['discoveredTestIds', 'executedTestIds', 'passedTestIds', 'skippedTestIds']
  const malformed = arrays.some(field => !uniqueText(report[field]))
  const subset = (child, parent) => report[child].every(id => report[parent].includes(id))
  return malformed || !isObject(report.counts) || !subset('executedTestIds', 'discoveredTestIds')
    || !subset('passedTestIds', 'executedTestIds') || !subset('skippedTestIds', 'discoveredTestIds')
    ? [issue('INVALID_TEST_REPORT', receipt, 'unique IDs and valid execution subsets', report)] : []
}
const carrierIssues = (receipt, report, accepted) => report === accepted ? [issue('INVALID_EVIDENCE_LIMITATION_CARRIER', receipt, 'exactly one reportArtifact or validated acceptedLimitation', receipt)] : []
const testIssues = (requirement, receipt, bindings, readArtifact, lineage, accepted) => {
  if (!isObject(receipt)) return [issue('INVALID_EVIDENCE_ROW', { evidenceId: requirement.id }, 'automated receipt object', receipt)]
  const hasReport = receipt.reportArtifact !== undefined; const limitation = receipt.acceptedLimitation !== undefined; const carrier = carrierIssues(receipt, hasReport, limitation)
  if (carrier.length > 0) return carrier; if (limitation) return accepted ? [] : []
  const parsed = parseReport(receipt, readArtifact)
  if (!parsed.report) return [...parsed.issues, ...bindingIssues(bindings, receipt, lineage)]
  const shape = reportShapeIssues(receipt, parsed.report)
  if (shape.length > 0) return [...shape, ...bindingIssues(bindings, receipt, lineage)]
  const report = parsed.report; const expected = requirement.expectedTests ?? []
  const counts = [['discovered', report.discoveredTestIds], ['executed', report.executedTestIds], ['passed', report.passedTestIds], ['skipped', report.skippedTestIds]]
  return [
    ...(!nonEmpty(report.discoveredTestIds) ? [issue('ZERO_TESTS_DISCOVERED', receipt, 'at least one discovered test', report.discoveredTestIds)] : []),
    ...(expected.some(id => !report.executedTestIds.includes(id)) ? [issue('MANDATORY_TEST_NOT_EXECUTED', receipt, expected, report.executedTestIds)] : []),
    ...(expected.some(id => report.skippedTestIds.includes(id)) ? [issue('MANDATORY_TEST_SKIPPED', receipt, expected, report.skippedTestIds)] : []),
    ...(expected.some(id => !report.passedTestIds.includes(id)) ? [issue('MANDATORY_TEST_NOT_PASSED', receipt, expected, report.passedTestIds)] : []),
    ...(report.exitCode !== 0 ? [issue('TEST_RUN_FAILED', receipt, 0, report.exitCode)] : []),
    ...(counts.some(([name, ids]) => report.counts[name] !== ids.length) ? [issue('TEST_COUNT_MISMATCH', receipt, Object.fromEntries(counts.map(([name, ids]) => [name, ids.length])), report.counts)] : []),
    ...bindingIssues(bindings, receipt, lineage),
  ]
}
const needsSixNodes = requirement => (requirement.expectedVisibleClaims ?? []).some(claim => /six ordered nodes/i.test(claim))
const hasSixNodeProof = receipt => (receipt?.observations ?? []).some(row => row?.claimId === 'six-node-order' && same(row.nodeLabels, NODE_LABELS))
const visualIssues = (requirement, receipt, bindings, readArtifact, lineage, accepted) => {
  if (!isObject(receipt)) return [issue('INVALID_EVIDENCE_ROW', { evidenceId: requirement.id }, 'visual receipt object', receipt)]
  if (receipt.acceptedLimitation !== undefined) return accepted ? [] : []
  const artifacts = Array.isArray(receipt.artifacts) ? receipt.artifacts : []
  const kinds = new Set(artifacts.map(row => row?.kind)); const missingKinds = (requirement.artifactKinds ?? []).filter(kind => !kinds.has(kind))
  return [
    ...(!MODES.has(receipt.mode) || !MODES.has(receipt.sourceMode) ? [issue('INVALID_EVIDENCE_MODE', receipt, [...MODES], { mode: receipt.mode, sourceMode: receipt.sourceMode })] : []),
    ...(receipt.mode === 'live' && receipt.sourceMode !== 'live' ? [issue('FIXTURE_AS_LIVE', receipt, 'live source', receipt.sourceMode)] : []),
    ...(!nonEmpty(artifacts) ? [issue('ARTIFACT_BYTES_MISSING', receipt, 'named artifacts', receipt.artifacts)] : []),
    ...(missingKinds.length > 0 ? [issue('MISSING_ARTIFACT_KIND', receipt, requirement.artifactKinds, [...kinds])] : []),
    ...(needsSixNodes(requirement) && !hasSixNodeProof(receipt) ? [issue('MISSING_SIX_NODE_PROOF', receipt, NODE_LABELS, receipt.observations)] : []),
    ...bindingIssues(bindings, receipt, lineage),
    ...artifacts.flatMap(row => artifactResult(receipt, row, readArtifact).issues),
  ]
}
const idIssues = (stage, receipts) => {
  const rows = [...(Array.isArray(receipts.testRuns) ? receipts.testRuns : []), ...(Array.isArray(receipts.visualArtifacts) ? receipts.visualArtifacts : [])]
  const actual = rows.map(row => row?.evidenceId); const expected = [...(stage.automated ?? []), ...(stage.visual ?? [])].map(row => row.id)
  return [
    ...(new Set(actual).size === actual.length ? [] : [issue('DUPLICATE_EVIDENCE_ID', null, 'unique evidence IDs', actual)]),
    ...(same([...actual].sort(), [...expected].sort()) ? [] : [issue('EVIDENCE_ID_MISMATCH', null, expected, actual)]),
  ]
}
export const validateReceipts = ({ stage, receipts, readArtifact, readRepositoryBytes, lineage, validateLimitations = validateAcceptedEvidenceLimitations }) => {
  if (!isObject(receipts) || receipts.schema !== 'cdt-stage-receipt/v1' || String(receipts.stageId) !== String(stage?.id)
    || !Array.isArray(receipts.testRuns) || !Array.isArray(receipts.visualArtifacts)) {
    return { valid: false, acceptedLimitations: [], issues: [issue('INVALID_RECEIPT_PACKET', null, { schema: 'cdt-stage-receipt/v1', stageId: stage?.id }, receipts)] }
  }
  const tests = new Map(receipts.testRuns.filter(isObject).map(row => [row.evidenceId, row])); const visuals = new Map(receipts.visualArtifacts.filter(isObject).map(row => [row.evidenceId, row]))
  const rows = [...receipts.testRuns, ...receipts.visualArtifacts]; const limits = validateLimitations({ stage, rows, readArtifact, readRepositoryBytes })
  const accepted = new Set(limits.acceptedLimitations.map(row => row.evidenceId))
  const issues = [...idIssues(stage, receipts), ...limits.issues,
    ...(stage.automated ?? []).flatMap(row => testIssues(row, tests.get(row.id) ?? receipts.testRuns.find(item => !isObject(item)), receipts.bindings, readArtifact, lineage, accepted.has(row.id))),
    ...(stage.visual ?? []).flatMap(row => visualIssues(row, visuals.get(row.id) ?? receipts.visualArtifacts.find(item => !isObject(item)), receipts.bindings, readArtifact, lineage, accepted.has(row.id)))]
  return { valid: issues.length === 0, acceptedLimitations: limits.acceptedLimitations, issues }
}
const within = (path, root) => path === root || (root.endsWith('/') && path.startsWith(root))
const validEdge = edge => isObject(edge) && ['oldBlob', 'newBlob'].every(field => edge[field] === null || BLOB.test(edge[field] ?? ''))
  && ['oldMode', 'newMode'].every(field => FILE_MODES.has(edge[field]))
const validChange = (row, contract, stage) => isObject(row) && safePath(row.path) && validEdge(row.index) && validEdge(row.worktree)
  && (stage?.ownedChanges ?? []).some(owner => safePath(owner?.path) && within(row.path, owner.path))
  && (contract?.pathCatalog ?? []).some(owner => safePath(owner?.path) && within(row.path, owner.path))
const inventoryDigest = inventory => {
  if (!isObject(inventory)) return null
  const { digest: _ignored, ...body } = inventory; return digest(JSON.stringify(body))
}
const validIdentity = node => node === null || (isObject(node) && BLOB.test(node.blob ?? '') && FILE_MODES.has(node.mode))
const validInventoryRows = value => value.tracked.every(row => isObject(row) && safePath(row.path)
  && validIdentity(row.index) && validIdentity(row.worktree))
  && value.untracked.every(row => isObject(row) && safePath(row.path) && BLOB.test(row.blob ?? '') && FILE_MODES.has(row.mode))
  && new Set([...value.tracked, ...value.untracked].map(row => row.path)).size === value.tracked.length + value.untracked.length
export const isValidInventory = value => isObject(value) && value.schema === 'cdt-git-inventory/v1'
  && Array.isArray(value.tracked) && Array.isArray(value.untracked) && HASH.test(value.digest ?? '')
  && validInventoryRows(value) && inventoryDigest(value) === value.digest
const retained = row => row.disposition !== 'unchanged'
const oldIdentity = edge => ({ blob: edge.oldBlob, mode: edge.oldMode })
const exactDeletion = (row, change) => change && row.current?.index === null && row.current?.worktree === null
  && change.index.newBlob === null && change.index.newMode === null && change.worktree.newBlob === null && change.worktree.newMode === null
  && same(row.baseline?.index, oldIdentity(change.index)) && same(row.baseline?.worktree, oldIdentity(change.worktree))
const classifyDeletions = (ownership, allowed) => {
  const changes = new Map(allowed.map(row => [row.path, row]))
  const files = ownership.files.map(row => exactDeletion(row, changes.get(row.path)) ? { ...row, disposition: 'owned' } : row)
  const { digest: _old, ...base } = ownership; const next = { ...base, files }; return { ...next, digest: digest(JSON.stringify(next)) }
}
const stagedOwnershipIssues = (baselineInventory, currentInventory) => {
  const baseline = new Map(baselineInventory.tracked.map(row => [row.path, row]))
  const tracked = new Map(currentInventory.tracked.map(row => [row.path, row]))
  const mismatches = (currentInventory.index ?? []).filter(row => {
    const before = baseline.get(row.path); const current = tracked.get(row.path)
    return !before || !current || before.indexStages || current.indexStages || !same(before.index, current.index)
  })
  return mismatches.length === 0 ? []
    : [issue('OWNERSHIP_MISMATCH', null, 'every current index entry preserves its exact baseline index identity', mismatches)]
}
export const validateOwnershipEvidence = ({ contract, stage, receipts, currentInventory,
  classifier = classifyOwnership }) => {
  const baseline = receipts?.baselineInventory; const allowed = receipts?.allowedChanges; const reviewed = receipts?.reviewedDispositions
  const changeRowsValid = Array.isArray(allowed) && allowed.every(row => validChange(row, contract, stage))
    && new Set(allowed.map(row => row?.path)).size === allowed.length
  const inventoryValid = isValidInventory(baseline) && isValidInventory(currentInventory)
  const reviewedValid = Array.isArray(reviewed) && reviewed.every(row => isObject(row) && safePath(row.path)
    && ['owned', 'foreign'].includes(row.disposition)) && new Set(reviewed.map(row => row?.path)).size === reviewed.length
  const shapeIssues = [
    ...(!changeRowsValid ? [issue('INVALID_ALLOWED_CHANGE', null, 'unique exact safe transitions within reviewed roots', allowed)] : []),
    ...(!inventoryValid ? [issue('INVALID_INVENTORY', null, 'hash-verified baseline and current inventory', { baseline, currentInventory })] : []),
    ...(!reviewedValid ? [issue('REVIEWED_DISPOSITION_MISMATCH', null, 'unique reviewed path dispositions', reviewed)] : []),
  ]
  if (shapeIssues.length > 0) return { valid: false, issues: shapeIssues, ownership: null }
  const ownership = classifyDeletions(classifier({ baseline, current: currentInventory, allowedChanges: allowed }), allowed)
  const changed = ownership.files.filter(retained); const expectedRows = canonicalRows(changed.map(row => ({ path: row.path, disposition: row.disposition })))
  const actualRows = canonicalRows(reviewed)
  const dispositionIssues = same(actualRows, expectedRows)
    ? [] : [issue('REVIEWED_DISPOSITION_MISMATCH', null, expectedRows, actualRows)]
  const ownershipIssues = changed.some(row => !['owned', 'foreign'].includes(row.disposition))
    ? [issue('OWNERSHIP_MISMATCH', null, 'only exact owned or explicitly foreign retained changes', changed)] : []
  const issues = [...dispositionIssues, ...ownershipIssues, ...stagedOwnershipIssues(baseline, currentInventory)]
  return { valid: issues.length === 0, issues, ownership }
}
