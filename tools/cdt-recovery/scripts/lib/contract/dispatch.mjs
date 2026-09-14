import { createHash } from 'node:crypto'
import { posix } from 'node:path'
import { validatePersonalRepositoryDeclaration } from '../evidence/installation.mjs'

const HASH = /^[a-f0-9]{64}$/
const REVIEW_TYPES = ['cold-implementer', 'cross-stage']
const TRANSITION_FIELDS = ['rootSessionId', 'sessionIdentityAssurance', 'freshSessionUserRef',
  'sessionObservabilityLimit', 'handoffPath', 'transitionReceiptPath']
const ITEM_FIELDS = ['id', 'stage', 'requirementIds', 'currentOwner', 'currentBehaviorEvidence', 'expectedBehavior',
  'redTest', 'greenChange', 'contract', 'verification', 'rollback', 'dependencies', 'openDecisions']
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const text = value => typeof value === 'string' && value.trim() === value && value.length > 0
const list = value => Array.isArray(value) ? value : []
const textList = value => Array.isArray(value) && value.length > 0 && value.every(text)
const same = (left, right) => JSON.stringify(left) === JSON.stringify(right)
const safePath = value => text(value) && !posix.isAbsolute(value) && !value.includes('\\')
  && !value.split('/').includes('..') && posix.normalize(value) === value
const hookPath = value => text(value) && !value.includes('\\') && !value.split('/').includes('..')
const confinedReceiptPath = (receiptPath, evidenceRoot) => {
  if (safePath(receiptPath)) return safePath(evidenceRoot)
  if (!posix.isAbsolute(receiptPath) || !posix.isAbsolute(evidenceRoot) || !hookPath(evidenceRoot)) return false
  const path = posix.relative(posix.resolve(evidenceRoot), posix.resolve(receiptPath))
  return path !== '' && path !== '..' && !path.startsWith('../') && !posix.isAbsolute(path)
}
const stable = value => Array.isArray(value) ? value.map(stable) : isObject(value)
  ? Object.fromEntries(Object.keys(value).sort().map(key => [key, stable(value[key])])) : value
export const canonicalValueDigest = value => createHash('sha256').update(JSON.stringify(stable(value)) ?? 'undefined').digest('hex')
const issue = (code, expected, actual) => ({ code, requirementId: 'R15', evidenceId: 'dispatch-packet', expected, actual })
const add = (condition, code, expected, actual) => condition ? [] : [issue(code, expected, actual)]
const unique = values => new Set(values).size === values.length
const within = (path, root) => path === root || (root.endsWith('/') && path.startsWith(root))
const metadataPathsValid = value => value === undefined
  || (textList(value) && unique(value) && value.every(safePath))

export const packetCore = packet => {
  const { packetDigest: _digest, ...body } = packet
  if (!body.closureGateHook) return body
  const expected = { ...(body.closureGateHook?.expected ?? {}) }
  delete expected.packetSha256
  return { ...body, closureGateHook: { ...body.closureGateHook, expected } }
}

const itemIssues = (items, stageId, ids) => items.flatMap(item => [
  ...add(isObject(item) && ITEM_FIELDS.every(field => item[field] !== undefined), 'INVALID_CANONICAL_WORK_ITEM', ITEM_FIELDS, item),
  ...add(item?.stage === stageId && text(item?.id) && textList(item?.requirementIds), 'WORK_ITEM_STAGE_MISMATCH', { stageId, ids }, item),
  ...add(isObject(item?.redTest) && isObject(item?.greenChange) && isObject(item?.verification)
    && text(item?.rollback) && Array.isArray(item?.dependencies), 'INCOMPLETE_EXECUTION_BINDING', 'RED/GREEN/evidence/rollback/dependencies', item),
])

const resolutionValid = finding => finding.materiality !== true || finding.disposition !== 'resolved'
  || (list(finding.resolutionEvidence).length > 0 && finding.resolutionEvidence.every(row => isObject(row)
    && text(row.revision) && textList(row.files) && textList(row.tests)))
const findingValid = (finding, type, ids) => isObject(finding) && finding.reviewType === type
  && text(finding.issueId) && textList(finding.workItemIds) && finding.workItemIds.every(id => ids.includes(id))
  && text(finding.decision) && textList(finding.evidence) && typeof finding.materiality === 'boolean'
  && text(finding.authority) && ['resolved', 'open-material', 'non-material'].includes(finding.disposition)
  && Array.isArray(finding.resolutionEvidence) && Array.isArray(finding.readinessReviewItems)
  && (finding.materiality === true ? finding.disposition !== 'non-material' : finding.disposition === 'non-material')

const reviewIssues = (reviews, planSha256, ids, reviewItems) => {
  const rows = list(reviews); const reviewers = rows.map(row => row?.reviewerId)
  const shape = rows.length === 2 && REVIEW_TYPES.every(type => rows.some(row => row?.reviewType === type))
    && reviewers.every(text) && unique(reviewers)
  const details = rows.flatMap(row => {
    const findings = list(row?.findings); const covered = new Set(findings.flatMap(finding => list(finding?.workItemIds)))
    return [
      ...add(row?.planSha256 === planSha256 && same(row?.workItemIds, ids), 'REVIEW_BINDING_MISMATCH', { planSha256, ids }, row),
      ...add(findings.length > 0 && findings.every(finding => findingValid(finding, row.reviewType, ids))
        && ids.every(id => covered.has(id)), 'INVALID_REVIEW_FINDINGS', 'valid findings covering every work item', findings),
    ]
  })
  const accounted = new Set(rows.flatMap(row => list(row?.findings)).flatMap(row => list(row?.readinessReviewItems))
    .map(row => `${row?.evidenceId ?? ''}:${row?.code ?? ''}`))
  const missing = list(reviewItems).filter(row => !accounted.has(`${row?.evidenceId ?? ''}:${row?.code ?? ''}`))
  const findings = rows.flatMap(row => list(row?.findings))
  const open = findings.filter(row => row?.materiality === true && row?.disposition === 'open-material')
  const unresolved = findings.filter(row => !resolutionValid(row))
  return [...add(shape, 'REVIEWS_NOT_INDEPENDENT', 'two independent cold/cross-stage reviewers', reviews),
    ...details, ...add(open.length === 0, 'OPEN_MATERIAL_REVIEW', [], open),
    ...add(unresolved.length === 0, 'INVALID_REVIEW_RESOLUTION', 'revision/files/tests resolution evidence', unresolved),
    ...add(missing.length === 0, 'READINESS_REVIEW_UNACCOUNTED', [], missing)]
}

const transitionIssues = value => {
  const assurance = value?.sessionIdentityAssurance
  const session = assurance === 'host-provided' ? text(value?.rootSessionId)
    && value?.freshSessionUserRef === null && value?.sessionObservabilityLimit === null
    : assurance === 'operator-attested' && value?.rootSessionId === null
      && text(value?.freshSessionUserRef) && text(value?.sessionObservabilityLimit)
  return add(TRANSITION_FIELDS.every(field => value?.[field] !== undefined) && session
    && safePath(value?.handoffPath) && safePath(value?.transitionReceiptPath),
  'INVALID_TRANSITION_BINDING', 'session identity and exact transition paths', value)
}

const pathIssues = (ownedPaths, protectedPaths, stage) => {
  const owned = list(ownedPaths); const foreign = list(protectedPaths)
  const roots = list(stage?.ownedChanges).map(row => row?.path).filter(safePath)
  return [
    ...add(textList(owned) && unique(owned) && owned.every(safePath), 'INVALID_OWNED_PATHS', 'unique safe owned paths', ownedPaths),
    ...add(owned.every(path => roots.some(root => within(path, root))), 'OWNED_PATH_OUTSIDE_STAGE', roots, owned),
    ...add(textList(foreign) && unique(foreign) && foreign.every(safePath), 'INVALID_PROTECTED_FOREIGN_PATHS', 'unique safe protected paths', protectedPaths),
    ...add(!foreign.some(path => roots.some(root => within(path, root) || within(root, path))),
      'OWNED_FOREIGN_PATH_OVERLAP', 'disjoint owned and protected roots', { owned, foreign }),
  ]
}

const hookIssues = ({ hook, stageId, planSha256, contractSha256, repositoryRoot }) => {
  const expectedArgv = ['node', 'tools/cdt-recovery/scripts/check.mjs', '--stage', stageId, '--contract', hook?.contractPath,
    '--receipt', hook?.receiptPath, '--evidence-root', hook?.evidenceRoot]
  const expected = hook?.expected
  return [
    ...add(isObject(hook) && hook.cwd === repositoryRoot && safePath(hook.contractPath)
      && confinedReceiptPath(hook.receiptPath, hook.evidenceRoot)
      && same(hook.argv, expectedArgv), 'INVALID_CLOSURE_GATE_HOOK', { cwd: repositoryRoot, argv: expectedArgv }, hook),
    ...add(isObject(expected) && expected.schema === 'cdt-stage-gate-result/v1' && expected.status === 'ready'
      && expected.stageId === stageId && expected.gate === 'stage-evidence' && expected.planSha256 === planSha256
      && expected.contractSha256 === contractSha256 && Array.isArray(expected.issues) && expected.issues.length === 0,
    'INVALID_CLOSURE_GATE_EXPECTATION', 'exact ready gate result bindings', expected),
  ]
}

const approvalIssues = (approval, stageId, planSha256, ids) => add(isObject(approval)
  && approval.source === 'user-message' && /^user-message:.+/.test(approval.ref ?? '') && approval.decision === 'approved'
  && approval.scope === 'implementation-plan' && approval.stageId === stageId
  && approval.planSha256 === planSha256 && same(approval.workItemIds, ids),
'PLAN_APPROVAL_MISMATCH', { stageId, planSha256, workItemIds: ids }, approval)

const readinessIssues = (readiness, planSha256, ids) => add(isObject(readiness) && readiness.ready === true
  && readiness.semanticReviewRequired === true && Array.isArray(readiness.issues) && readiness.issues.length === 0 && Array.isArray(readiness.reviewItems)
  && readiness.reviewItems.every(row => isObject(row) && text(row.code) && text(row.evidenceId))
  && readiness.planSha256 === planSha256 && same(readiness.workItemIds, ids),
'READINESS_BINDING_MISMATCH', { ready: true, semanticReviewRequired: true, issues: [], planSha256, workItemIds: ids }, readiness)

const projections = items => ({
  redTests: items.map(item => ({ workItemId: item.id, ...item.redTest })),
  greenChanges: items.map(item => ({ workItemId: item.id, ...item.greenChange })),
  requiredEvidence: items.map(item => ({ workItemId: item.id, evidence: item.verification.evidence })),
  rollbacks: items.map(item => ({ workItemId: item.id, rollback: item.rollback })),
  dependencies: items.map(item => ({ workItemId: item.id, dependencies: item.dependencies })),
})

export const createDispatchPacket = ({ basePacket, stage, implementationPlan, readinessResult, planReviews,
  planApproval, ownedPaths, protectedForeignPaths, nonGoals, closureGateHook, contractSha256, repositoryRoot }) => {
  const stageId = String(basePacket.stageId); const ids = list(stage.workItems); const items = list(implementationPlan?.workItems)
  const planSha256 = canonicalValueDigest(implementationPlan)
  const issues = [
    ...add(implementationPlan?.schemaVersion === 'implementation-plan/v1' && same(items.map(item => item?.id), ids),
      'IMPLEMENTATION_PLAN_SELECTION_MISMATCH', ids, items.map(item => item?.id)),
    ...itemIssues(items, stageId, ids), ...transitionIssues(basePacket),
    ...add(metadataPathsValid(stage?.metadataOnlyChanges) && same(basePacket?.metadataOnlyChanges,
      stage?.metadataOnlyChanges), 'METADATA_ONLY_BINDING_MISMATCH', stage?.metadataOnlyChanges, basePacket?.metadataOnlyChanges),
    ...validatePersonalRepositoryDeclaration(basePacket.personalRepository).issues,
    ...readinessIssues(readinessResult, planSha256, ids),
    ...reviewIssues(planReviews, planSha256, ids, readinessResult?.reviewItems), ...approvalIssues(planApproval, stageId, planSha256, ids),
    ...pathIssues(ownedPaths, protectedForeignPaths, stage),
    ...add(textList(nonGoals) && unique(nonGoals), 'INVALID_NON_GOALS', 'unique nonempty non-goals', nonGoals),
    ...add(HASH.test(contractSha256 ?? ''), 'INVALID_CONTRACT_DIGEST', 'SHA-256', contractSha256),
    ...hookIssues({ hook: closureGateHook, stageId, planSha256: basePacket.approvedPlan.digestSet
      .find(row => row.path === basePacket.approvedPlan.path)?.sha256, contractSha256, repositoryRoot }),
  ]
  if (issues.length > 0) return { valid: false, issues, packet: null }
  const packet = { ...basePacket, workItemIds: ids, workItems: structuredClone(items),
    implementationPlan: structuredClone(implementationPlan), implementationPlanSha256: planSha256,
    ...projections(items), readinessResult: structuredClone(readinessResult), planReviews: structuredClone(planReviews),
    planApproval: structuredClone(planApproval), ownedPaths: [...ownedPaths], protectedForeignPaths: [...protectedForeignPaths],
    nonGoals: [...nonGoals], contractSha256, closureGateHook: structuredClone(closureGateHook),
    ...(stage.metadataOnlyChanges ? { metadataOnlyChanges: [...stage.metadataOnlyChanges] } : {}) }
  const packetDigest = canonicalValueDigest(packetCore(packet))
  return { valid: true, issues: [], packet: { ...packet, packetDigest,
    closureGateHook: { ...packet.closureGateHook, expected: { ...packet.closureGateHook.expected, packetSha256: packetDigest } } } }
}

export const dispatchPacketIssues = packet => {
  const ids = list(packet?.workItemIds); const items = list(packet?.workItems); const derived = projections(items)
  const planSha256 = canonicalValueDigest(packet?.implementationPlan)
  const digest = canonicalValueDigest(packetCore(packet)); const expectedPlan = packet?.approvedPlan?.digestSet
    ?.find(row => row.path === packet?.approvedPlan?.path)?.sha256
  return [
    ...add(packet?.schema === 'cdt-stage-dispatch/v1' && textList(ids) && unique(ids) && same(items.map(item => item?.id), ids), 'INVALID_DISPATCH_PACKET', 'canonical packet and item IDs', packet),
    ...add(packet?.implementationPlan?.schemaVersion === 'implementation-plan/v1'
      && same(packet?.implementationPlan?.workItems, items), 'IMPLEMENTATION_PLAN_SELECTION_MISMATCH', items, packet?.implementationPlan),
    ...itemIssues(items, String(packet?.stageId), ids), ...transitionIssues(packet),
    ...add(metadataPathsValid(packet?.metadataOnlyChanges), 'METADATA_ONLY_BINDING_MISMATCH',
      'optional unique safe exact paths', packet?.metadataOnlyChanges),
    ...validatePersonalRepositoryDeclaration(packet?.personalRepository).issues,
    ...add(packet?.implementationPlanSha256 === planSha256, 'IMPLEMENTATION_PLAN_DIGEST_MISMATCH', planSha256, packet?.implementationPlanSha256),
    ...Object.entries(derived).flatMap(([field, value]) => add(same(packet?.[field], value), 'DISPATCH_PROJECTION_MISMATCH', { field, value }, packet?.[field])),
    ...readinessIssues(packet?.readinessResult, planSha256, ids), ...reviewIssues(packet?.planReviews, planSha256, ids, packet?.readinessResult?.reviewItems),
    ...approvalIssues(packet?.planApproval, String(packet?.stageId), planSha256, ids), ...pathIssues(packet?.ownedPaths, packet?.protectedForeignPaths, packet),
    ...add(textList(packet?.nonGoals) && unique(packet.nonGoals), 'INVALID_NON_GOALS', 'unique nonempty non-goals', packet?.nonGoals),
    ...add(HASH.test(packet?.contractSha256 ?? ''), 'INVALID_CONTRACT_DIGEST', 'SHA-256', packet?.contractSha256),
    ...hookIssues({ hook: packet?.closureGateHook, stageId: String(packet?.stageId), planSha256: expectedPlan,
      contractSha256: packet?.contractSha256, repositoryRoot: packet?.closureGateHook?.cwd }),
    ...add(packet?.packetDigest === digest && packet?.closureGateHook?.expected?.packetSha256 === digest,
      'PACKET_DIGEST_MISMATCH', digest, { packetDigest: packet?.packetDigest, hook: packet?.closureGateHook?.expected?.packetSha256 }),
  ]
}
