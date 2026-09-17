import { createHash } from 'node:crypto'
import { assessDecisionRefs, validateContract as validateContractSchema } from './lib/contract/schema.mjs'
import { createDispatchPacket } from './lib/contract/dispatch.mjs'
import { validateModelPolicy } from './lib/contract/modelPolicy.mjs'
import { reduceStageEvent } from './lib/contract/transition.mjs'
import { validateTopology } from './lib/git/topology.mjs'
const issue = (code, expected, actual, evidenceId = 'stage-entry') => ({ code, requirementId: 'R15', evidenceId, expected, actual })
const isText = value => typeof value === 'string' && value.trim().length > 0
const digest = bytes => createHash('sha256').update(bytes).digest('hex')
const stageSection = (bytes, stageId) => Buffer.from(bytes).toString('utf8')
  .match(new RegExp(`^### Stage ${stageId}\\b[\\s\\S]*?(?=^### Stage \\d+\\b|(?![\\s\\S]))`, 'm'))?.[0] ?? ''
const validateSession = options => {
  if (isText(options.rootSessionId)) return []
  if (!options.freshSessionAttested) return [issue('SESSION_IDENTITY_REQUIRED', 'host identity or explicit operator attestation', null)]
  const attested = /^user-message:.+/.test(options.freshSessionUserRef ?? '')
    && isText(options.sessionObservabilityLimit)
  return attested ? [] : [issue('SESSION_ATTESTATION_REQUIRED', {
    userMessageRef: 'user-message:<fresh-session-entry>',
    observabilityLimit: 'non-empty disclosure',
  }, {
    userMessageRef: options.freshSessionUserRef,
    observabilityLimit: options.sessionObservabilityLimit,
  })]
}
const modelResult = options => validateModelPolicy({
  requested: { role: options.contract.modelPolicy?.role, model: options.contract.modelPolicy?.model,
    reasoningEffort: options.contract.modelPolicy?.reasoningEffort },
  configured: options.configured,
  loaded: options.loaded,
  resolved: options.resolved,
  fallback: options.contract.modelPolicy?.fallback,
  retry: options.retry,
})
const topologyResult = (options, repository) => validateTopology({
  expected: {
    stageBranch: options.contract.stages?.[options.stageId]?.branch, integration: options.contract.repo?.integration,
    acceptedBase: options.contract.repo?.integration, acceptedHeadSha: options.expectedHeadSha,
    expectedPrNumber: options.prNumber,
    acceptedPrState: options.prNumber === null || options.prNumber === undefined
      ? null : (options.acceptedPrState ?? 'OPEN'),
    defaultBranch: options.contract.repo?.finalBase, protectedBranches: options.contract.repo?.protectedBranches ?? [],
  },
  actual: repository,
})
const transitionResult = options => reduceStageEvent({
  stageId: options.stageId, status: 'planned', nextStageAllowed: false,
}, {
  type: 'start', baselineApproved: Boolean(options.contract.approvedPlan?.approvalRef),
  rootSessionId: options.rootSessionId, freshSessionAttested: options.freshSessionAttested,
  freshSessionUserRef: options.freshSessionUserRef,
  sessionObservabilityLimit: options.sessionObservabilityLimit,
  predecessor: options.predecessor,
})
const transitionIssues = transition => transition.status === 'blocked'
  ? transition.blockedReasons.map(code => issue(code, 'valid predecessor and fresh root session', null))
  : []
const requirementsFor = (requirements, stageId) => (requirements ?? [])
  .filter(row => row.stages?.includes(String(stageId)))
  .map(row => row.id)
const readDigest = async (readRepositoryBytes, path) => {
  try {
    const bytes = await readRepositoryBytes(path)
    return bytes === null || bytes === undefined ? { bytes: null, sha256: null } : { bytes, sha256: digest(bytes) }
  } catch {
    return { bytes: null, sha256: null }
  }
}
const referenceRows = manifest => [
  ...(manifest?.acceptanceInputs ?? []).map(row => ({ path: row.path, sha256: row.sha256 })),
  ...(manifest?.files ?? []).flatMap(row => [
    ...(row.sourcePath ? [{ path: row.sourcePath, sha256: row.sourceSha256 }] : []),
    { path: `${manifest.derivativeRoot}/${row.relativePath}`, sha256: row.derivativeSha256 },
  ]),
]
const verifyReferenceMembers = async (readRepositoryBytes, manifestBytes) => {
  let rows
  try { rows = referenceRows(JSON.parse(Buffer.from(manifestBytes).toString('utf8'))) } catch { return { issues: [], rows: [] } }
  const outcomes = await Promise.all(rows.map(async row => ({ row, actual: await readDigest(readRepositoryBytes, row.path) })))
  return {
    issues: outcomes.flatMap(({ row, actual }) => actual.sha256 === row.sha256
      ? [] : [issue('REFERENCE_MEMBER_DIGEST_MISMATCH', row.sha256, actual.sha256, row.path)]),
    rows: outcomes.map(({ row, actual }) => ({ path: row.path, sha256: actual.sha256 })),
  }
}
const verifyApprovedInputs = async (options, stage) => {
  const rows = Array.isArray(options.contract.approvedPlan?.digestSet) ? options.contract.approvedPlan.digestSet : []
  const outcomes = await Promise.all(rows.map(async row => ({
    row, actual: await readDigest(options.readRepositoryBytes, row.path),
  })))
  const planIssues = outcomes.flatMap(({ row, actual }) => actual.sha256 === row.sha256
    ? [] : [issue('APPROVED_PLAN_DIGEST_MISMATCH', row.sha256, actual.sha256, row.path)])
  const approved = outcomes.find(({ row }) => row.path === options.contract.approvedPlan?.path)
  const milestoneIssues = approved?.actual.bytes
    && stageSection(approved.actual.bytes, options.stageId).includes(`**Milestone:** ${stage.milestone}`)
    ? [] : [issue('MILESTONE_NOT_APPROVED', stage.milestone, options.contract.approvedPlan?.path)]
  const referencePath = options.contract.reference?.manifestPath
  const reference = await readDigest(options.readRepositoryBytes, referencePath)
  const referenceMembers = reference.bytes ? await verifyReferenceMembers(options.readRepositoryBytes, reference.bytes) : { issues: [], rows: [] }
  const referenceIssues = reference.sha256 === options.contract.reference?.sha256
    ? [] : [issue('REFERENCE_DIGEST_MISMATCH', options.contract.reference?.sha256, reference.sha256, referencePath)]
  return {
    issues: [...planIssues, ...milestoneIssues, ...referenceIssues, ...referenceMembers.issues],
    binding: {
      approvedPlan: { path: options.contract.approvedPlan?.path, approvalRef: options.contract.approvedPlan?.approvalRef,
        digestSet: outcomes.map(({ row, actual }) => ({ path: row.path, sha256: actual.sha256, disposition: row.disposition })) },
      reference: { path: referencePath, sha256: reference.sha256, digestSet: referenceMembers.rows },
    },
  }
}
const verifyPredecessor = async options => {
  if (String(options.stageId) === '0' && options.predecessor === null) return { issues: [], binding: null }
  const predecessor = options.predecessor
  if (predecessor?.status !== 'handoff-committed' || !predecessor.handoff) {
    return { issues: [], binding: null }
  }
  if (typeof options.readPredecessorHandoff !== 'function') {
    return { issues: [issue('PREDECESSOR_GIT_READER_REQUIRED', 'injected committed handoff reader', null)], binding: null }
  }
  let actual
  try {
    actual = await options.readPredecessorHandoff({
      commitSha: predecessor.handoff.commitSha, path: predecessor.handoff.path,
    })
  } catch (error) {
    return { issues: [issue('PREDECESSOR_HANDOFF_UNREADABLE', predecessor.handoff, error?.message)], binding: null }
  }
  const actualDigest = actual?.contentBytes === undefined ? null : digest(actual.contentBytes)
  const issues = [
    ...(predecessor.merge?.sha === predecessor.handoff.mergeSha
      ? [] : [issue('PREDECESSOR_MERGE_IDENTITY_MISMATCH', predecessor.merge?.sha, predecessor.handoff.mergeSha)]),
    ...(actual?.commitSha === predecessor.handoff.commitSha
      ? [] : [issue('PREDECESSOR_HANDOFF_COMMIT_MISMATCH', predecessor.handoff.commitSha, actual?.commitSha)]),
    ...(actual?.treeSha === predecessor.handoff.treeSha
      ? [] : [issue('PREDECESSOR_HANDOFF_TREE_MISMATCH', predecessor.handoff.treeSha, actual?.treeSha)]),
    ...(actualDigest === predecessor.handoff.contentSha256
      ? [] : [issue('PREDECESSOR_HANDOFF_DIGEST_MISMATCH', predecessor.handoff.contentSha256, actualDigest)]),
    ...(actual?.contentBytes && Buffer.from(actual.contentBytes).toString('utf8').includes(predecessor.merge?.sha)
      ? [] : [issue('PREDECESSOR_MERGE_NOT_IN_HANDOFF', predecessor.merge?.sha, predecessor.handoff.path)]),
  ]
  return { issues, binding: issues.length === 0 ? structuredClone(predecessor) : null }
}
const modelBinding = (options, model) => ({
  requested: { role: options.contract.modelPolicy?.role, model: options.contract.modelPolicy?.model,
    reasoningEffort: options.contract.modelPolicy?.reasoningEffort },
  configured: { ...options.configured }, loaded: { ...options.loaded },
  resolved: options.resolved ? { ...options.resolved } : null,
  fallback: options.contract.modelPolicy?.fallback, configurationDigest: options.contract.modelPolicy?.configurationDigest,
  status: model.status,
})
const createBasePacket = (options, stage, model, verified, predecessor) => ({
  schema: 'cdt-stage-dispatch/v1', workstreamId: options.contract.workstreamId,
  contractRevision: options.contract.revision, stageId: String(options.stageId),
  milestone: stage.milestone, branch: stage.branch, integration: options.contract.repo.integration,
  handoffPath: stage.handoffPath, transitionReceiptPath: stage.transitionReceiptPath,
  personalRepository: structuredClone(options.contract.personalRepository), ownedChanges: stage.ownedChanges.map(row => ({ ...row })),
  ...(stage.metadataOnlyChanges ? { metadataOnlyChanges: [...stage.metadataOnlyChanges] } : {}),
  automated: stage.automated.map(row => ({ ...row })),
  visual: stage.visual.map(row => ({ ...row })),
  requirementIds: requirementsFor(options.contract.requirements, options.stageId),
  rootSessionId: options.rootSessionId,
  sessionIdentityAssurance: options.rootSessionId ? 'host-provided' : 'operator-attested',
  freshSessionUserRef: options.rootSessionId ? null : options.freshSessionUserRef,
  sessionObservabilityLimit: options.rootSessionId ? null : options.sessionObservabilityLimit,
  predecessor, ...verified,
  model: modelBinding(options, model), modelStatus: model.status,
  bounded: true, nextStageAllowed: false,
})
export const startStage = async options => {
  const contractValidator = options.validateContract ?? validateContractSchema
  const contract = contractValidator(options.contract)
  const stage = options.contract?.stages?.[options.stageId]
  const stageIssues = stage ? [] : [issue('STAGE_NOT_FOUND', options.stageId, null)]
  const decisions = stage ? assessDecisionRefs({ contract: options.contract, stageId: String(options.stageId) }) : { issues: [] }
  if (contract.issues.length > 0 || stageIssues.length > 0 || decisions.issues.length > 0) {
    return { allowed: false, issues: [...contract.issues, ...stageIssues, ...decisions.issues], packet: null }
  }
  const sessionIssues = validateSession(options)
  const [repository, verified, predecessor] = await Promise.all([
    options.readRepositoryState(),
    verifyApprovedInputs(options, stage),
    verifyPredecessor(options),
  ])
  const model = modelResult(options)
  const topology = topologyResult(options, repository)
  const transition = transitionResult(options)
  const issues = [
    ...contract.issues, ...stageIssues, ...sessionIssues,
    ...model.issues, ...topology.issues, ...transitionIssues(transition),
    ...verified.issues, ...predecessor.issues,
  ]
  if (issues.length > 0) return { allowed: false, issues, packet: null }
  const dispatch = createDispatchPacket({ basePacket: createBasePacket(options, stage, model, verified.binding, predecessor.binding), stage,
    implementationPlan: options.implementationPlan, readinessResult: options.readinessResult,
    planReviews: options.planReviews, planApproval: options.planApproval, ownedPaths: options.ownedPaths,
    protectedForeignPaths: options.protectedForeignPaths, nonGoals: options.nonGoals,
    closureGateHook: options.closureGateHook, contractSha256: options.contractSha256, repositoryRoot: options.repositoryRoot,
  })
  return dispatch.valid ? { allowed: true, issues: [], packet: dispatch.packet }
    : { allowed: false, issues: dispatch.issues, packet: null }
}
