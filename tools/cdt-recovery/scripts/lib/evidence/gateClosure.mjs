const issue = (code, expected, actual) => ({
  code, requirementId: null, evidenceId: null, expected, actual,
})

const artifactRows = lineage => [lineage?.baseline?.artifact, lineage?.baseline?.inventoryArtifact,
  ...(lineage?.baseline?.acceptanceRefs ?? []),
  ...(lineage?.baseline?.evidence ?? []).flatMap(row => [row?.receipt, ...(row?.acceptanceRefs ?? [])]),
  ...(lineage?.deltas ?? []).flatMap(delta => [delta?.from?.inventoryArtifact, delta?.to?.inventoryArtifact, delta?.reviewer?.report,
    ...(delta?.reruns ?? []).map(row => row?.receipt), ...(delta?.reused ?? []).flatMap(row => [row?.receipt, ...(row?.acceptanceRefs ?? [])])])]
  .filter(row => row?.path && row?.sha256)

const readLineageArtifacts = (lineage, readArtifact) => {
  const artifacts = new Map(); const byPath = new Map(); const issues = []
  const load = artifact => {
    try {
      const bytes = readArtifact(artifact.path); const actual = createHash('sha256').update(bytes).digest('hex')
      if (actual !== artifact.sha256) {
        issues.push(issue('LINEAGE_ARTIFACT_DIGEST_MISMATCH', artifact.sha256, actual)); return
      }
      artifacts.set(artifact.sha256, bytes); byPath.set(artifact.path, bytes)
    } catch (error) {
      issues.push(issue('LINEAGE_ARTIFACT_BYTES_MISSING', artifact.path, error?.message ?? String(error)))
    }
  }
  artifactRows(lineage).forEach(load)
  try {
    const baselineBytes = byPath.get(lineage?.baseline?.artifact?.path)
    const baseline = JSON.parse(Buffer.from(baselineBytes).toString('utf8'))
    baseline.evidence?.flatMap(row => [row.receipt, ...(row.acceptanceRefs ?? [])]).filter(Boolean).forEach(load)
  } catch { /* lineage validator reports malformed baseline bytes */ }
  return { artifacts, byPath, issues }
}

const receiptPayload = (artifact, byPath, readArtifact) => {
  try {
    const bytes = byPath.has(artifact?.path) ? byPath.get(artifact.path) : readArtifact(artifact.path)
    return JSON.parse(Buffer.from(bytes).toString('utf8'))
  } catch { return null }
}

const readInventory = (artifact, readArtifact) => {
  try { return JSON.parse(Buffer.from(readArtifact(artifact?.path)).toString('utf8')) } catch { return null }
}

const lineageInventories = (lineage, readArtifact) => new Map([
  lineage?.baseline?.inventoryArtifact,
  ...(lineage?.deltas ?? []).flatMap(delta => [delta?.from?.inventoryArtifact, delta?.to?.inventoryArtifact]),
].filter(Boolean).map(artifact => {
  const value = readInventory(artifact, readArtifact)
  return [value?.digest, value]
}).filter(([digest]) => digest))

const composeReceipts = (effectiveEvidence, byPath, readArtifact, stageId) => {
  const rows = effectiveEvidence.flatMap(row => {
    const value = receiptPayload(row.receipt, byPath, readArtifact)
    if (Array.isArray(value?.testRuns) || Array.isArray(value?.visualArtifacts)) {
      return [...(value.testRuns ?? []), ...(value.visualArtifacts ?? [])].filter(item => item?.evidenceId === row.evidenceId)
    }
    if (value?.schema === 'cdt-evidence-receipt/v2' && value.evidenceId === row.evidenceId) {
      return value.evidence?.evidenceId === row.evidenceId ? [value.evidence] : []
    }
    return value?.evidenceId === row.evidenceId ? [value] : []
  })
  return { schema: 'cdt-stage-receipt/v1', stageId: String(stageId), testRuns: rows.filter(row => !row?.mode),
    visualArtifacts: rows.filter(row => row?.mode) }
}

const commandIssues = (stage, lineage) => (stage?.automated ?? []).flatMap(requirement => {
  const declaration = (lineage?.manifestDeclarations ?? []).find(row => row?.evidenceId === requirement.id)
  const expected = { argv: requirement.argv, cwd: requirement.cwd }
  return JSON.stringify(declaration?.command) === JSON.stringify(expected) ? []
    : [issue('LINEAGE_COMMAND_BINDING_MISMATCH', expected, declaration?.command)]
})

export const validateLineageClosure = ({ evidenceLineage, runtime, readArtifact, stage,
  validateEvidenceLineage = validateLineage }) => {
  const loaded = readLineageArtifacts(evidenceLineage, readArtifact)
  const runtimeIssues = runtime?.issues ?? [issue('LINEAGE_RUNTIME_UNAVAILABLE', 'independent runtime facts', runtime)]
  const validated = validateEvidenceLineage({ baseline: evidenceLineage?.baseline, deltas: evidenceLineage?.deltas,
    artifactsByHash: loaded.artifacts, authoritativeTransitions: runtime?.authoritativeTransitions,
    currentManifests: runtime?.currentManifests })
  const issues = [...loaded.issues, ...runtimeIssues, ...commandIssues(stage, evidenceLineage), ...(validated.issues ?? [])]
  const lineage = { ...validated, schema: 'cdt-evidence-lineage-result/v2', valid: issues.length === 0 }
  return { valid: lineage.valid, lineage,
    receipts: composeReceipts(lineage.effectiveEvidence ?? [], loaded.byPath, readArtifact, stage?.id), issues }
}

export const adaptCaptures = ({ receipts, stage, bindings, adapter }) => {
  const rows = Array.isArray(receipts.browserCaptures) ? receipts.browserCaptures : []
  const outcomes = rows.map(row => {
    const capture = row?.capture ?? row; const evidenceId = capture?.evidenceId
    const requirement = (stage.visual ?? []).find(item => item.id === evidenceId)
    return requirement ? adapter({ capture, requirement, stageId: stage.id, bindings })
      : { receipt: null, issues: [issue('EVIDENCE_ID_MISMATCH', (stage.visual ?? []).map(item => item.id), evidenceId)] }
  })
  const adapted = outcomes.flatMap(outcome => outcome.receipt ? [outcome.receipt] : [])
  return { receipts: { ...receipts, visualArtifacts: [...(receipts.visualArtifacts ?? []), ...adapted] },
    issues: outcomes.flatMap(outcome => outcome.issues ?? []) }
}

export const readRuntimeValue = async (reader, input, code) => {
  try { return { value: await reader(input), issues: [] } } catch (error) {
    return { value: null, issues: [issue(code, 'read-only current repository state', error?.message ?? String(error))] }
  }
}

export const topologyBinding = (contract, stage, receipt) => ({
  ...(receipt?.topology ?? {}), stageBranch: stage.branch, integration: contract.repo?.integration,
})

export const packetBinding = (repository, contract, stage, receipts, currentInventory, ownership, installation) => ({ ...receipts.dispatchBindings,
  ...repository.binding,
  allowedChanges: receipts.allowedChanges, baselineInventoryDigest: receipts.baselineInventory?.digest,
  currentInventoryDigest: currentInventory?.digest, ownershipDigest: ownership?.digest,
  reviewedDispositions: receipts.reviewedDispositions, modelPolicy: contract.modelPolicy,
  topology: topologyBinding(contract, stage, receipts),
  ...(installation?.digest ? { personalInstallationDigest: installation.digest } : {}),
})

export const evaluateClosure = async ({ contract, stage, receipts, sourceOutcome, readArtifact,
  readRepositoryBytes, repositoryRoot, collectCurrentInventory, readRepositoryState, readModelState,
  readEvidenceLineageState = readRuntimeLineageState, readText, installationReaders, validators }) => {
  const [inventoryRead, repositoryRead, modelRead] = await Promise.all([
    readRuntimeValue(collectCurrentInventory, { repositoryRoot }, 'CURRENT_INVENTORY_UNAVAILABLE'),
    readRuntimeValue(readRepositoryState, { repositoryRoot, receipt: receipts, contract }, 'CURRENT_TOPOLOGY_UNAVAILABLE'),
    readRuntimeValue(readModelState, { repositoryRoot, receipt: receipts, contract, readText }, 'CURRENT_MODEL_STATE_UNAVAILABLE'),
  ])
  const repository = validators.verifyRepositoryBindings({ contract, stage, readRepositoryBytes })
  const ownership = validators.validateOwnershipEvidence({ contract, stage, receipts, currentInventory: inventoryRead.value })
  const dispatch = (validators.validateDispatchBindings ?? validateDispatchBindings)({
    contract, stage, receipts, repository, model: modelRead.value })
  const installation = contract.personalRepository
    ? await (validators.validatePersonalInstallationReceipt ?? validatePersonalInstallationReceipt)({
      declaration: contract.personalRepository, receipt: receipts.personalInstallation, readArtifact, readers: installationReaders,
    }) : { valid: true, digest: null, issues: [] }
  const v2 = receipts.evidenceLineage?.schema === 'cdt-evidence-lineage/v2'
  const inventoriesByDigest = v2 ? lineageInventories(receipts.evidenceLineage, readArtifact) : new Map()
  const baselineInventory = v2 ? inventoriesByDigest.get(receipts.evidenceLineage.baseline?.inventoryDigest)
    ?? readInventory(receipts.evidenceLineage.baseline?.inventoryArtifact, readArtifact) : null
  const lineageRuntimeRead = v2 ? await readRuntimeValue(readEvidenceLineageState, { repositoryRoot,
    evidenceLineage: receipts.evidenceLineage, baselineInventory, currentInventory: inventoryRead.value, inventoriesByDigest, stage,
    virtualInputs: { 'personal-installation': installation.digest }, readEvidenceArtifact: readArtifact },
  'LINEAGE_RUNTIME_UNAVAILABLE') : null
  const bindings = packetBinding(repository, contract, stage, receipts, inventoryRead.value, ownership.ownership, installation)
  const packet = dispatch.valid ? validators.validatePacketArtifact({ receipt: receipts, expected: bindings, readArtifact })
    : { valid: false, packetDigest: null, issues: [] }
  const model = modelRead.value ?? {}; const repositoryState = repositoryRead.value ?? {}
  const captured = v2 ? { receipts, issues: [] }
    : adaptCaptures({ receipts, stage, bindings, adapter: validators.adaptBrowserCapture })
  const lineage = v2 ? validateLineageClosure({ evidenceLineage: receipts.evidenceLineage, stage,
    runtime: lineageRuntimeRead.value, readArtifact,
    validateEvidenceLineage: validators.validateEvidenceLineage ?? validateLineage }) : null
  const effectiveReceipts = lineage?.receipts ?? captured.receipts
  const receiptValidation = validators.validateReceipts({ stage, receipts: effectiveReceipts, readArtifact,
    lineage: lineage?.lineage })
  const evidence = createClosureEvidenceDigest({ stage, receipts: effectiveReceipts, identities: {
    dispatchPacketDigest: packet.packetDigest,
    candidateCommit: receipts.candidateCommit ?? bindings.topology?.acceptedHeadSha,
    candidateTreeDigest: receipts.candidateTreeDigest,
    codeDigest: receipts.bindings?.codeDigest,
    sourceDigest: receipts.bindings?.sourceDigest,
    sourceBundleDigests: receipts.sourceBundleDigests,
    referenceDigest: bindings.referenceDigest,
    baselineInventoryDigest: bindings.baselineInventoryDigest,
    currentInventoryDigest: bindings.currentInventoryDigest,
    ownershipDigest: bindings.ownershipDigest,
  }, ...(lineage ? { lineage: lineage.lineage } : {}) })
  const evidenceValid = evidence.valid && receiptValidation.valid && captured.issues.length === 0
    && (!lineage || lineage.valid) && repository.valid && ownership.valid && installation.valid && sourceOutcome.valid
  return [validators.validateContract(contract), sourceOutcome,
    validators.assessReadiness({ contract, stage: stage.id, sourceInventory: receipts.sourceInventory }),
    repository, dispatch, packet, { valid: captured.issues.length === 0, issues: captured.issues },
    ...(lineage ? [lineage] : []),
    receiptValidation,
    ownership,
    validators.validateModelPolicy({ requested: contract.modelPolicy, configured: model.configured,
      loaded: model.loaded, resolved: model.resolved, fallback: contract.modelPolicy?.fallback, retry: model.retry }),
    validators.validateTopology({ expected: { ...topologyBinding(contract, stage, receipts),
      defaultBranch: repositoryState.defaultBranch, protectedBranches: repositoryState.protectedBranches }, actual: repositoryState.actual }),
    evidence,
    validators.validateApproval({ approval: receipts.approval, evidenceDigest: evidence.digest, evidenceValid, stage }),
    { valid: inventoryRead.issues.length === 0, issues: inventoryRead.issues },
    { valid: repositoryRead.issues.length === 0, issues: repositoryRead.issues },
    ...(lineageRuntimeRead ? [{ valid: lineageRuntimeRead.issues.length === 0, issues: lineageRuntimeRead.issues }] : []),
    { valid: modelRead.issues.length === 0, issues: modelRead.issues }, installation]
}
import { createClosureEvidenceDigest } from './closureEvidence.mjs'
import { validateDispatchBindings } from './receipts.mjs'
import { validatePersonalInstallationReceipt } from './installation.mjs'
import { validateEvidenceLineage as validateLineage } from './evidenceLineage.mjs'
import { readEvidenceLineageState as readRuntimeLineageState } from './runtime.mjs'
import { createHash } from 'node:crypto'
