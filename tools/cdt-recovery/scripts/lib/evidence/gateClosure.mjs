const issue = (code, expected, actual) => ({
  code, requirementId: null, evidenceId: null, expected, actual,
})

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
  readText, installationReaders, validators }) => {
  const [inventoryRead, repositoryRead, modelRead] = await Promise.all([
    readRuntimeValue(collectCurrentInventory, { repositoryRoot }, 'CURRENT_INVENTORY_UNAVAILABLE'),
    readRuntimeValue(readRepositoryState, { repositoryRoot, receipt: receipts, contract }, 'CURRENT_TOPOLOGY_UNAVAILABLE'),
    readRuntimeValue(readModelState, { repositoryRoot, receipt: receipts, contract, readText }, 'CURRENT_MODEL_STATE_UNAVAILABLE'),
  ])
  const repository = validators.verifyRepositoryBindings({ contract, stage, readRepositoryBytes })
  const ownership = validators.validateOwnershipEvidence({ contract, stage, receipts, currentInventory: inventoryRead.value })
  const dispatch = validateDispatchBindings({ contract, stage, receipts, repository, model: modelRead.value })
  const installation = contract.personalRepository
    ? await (validators.validatePersonalInstallationReceipt ?? validatePersonalInstallationReceipt)({
      declaration: contract.personalRepository, receipt: receipts.personalInstallation, readArtifact, readers: installationReaders,
    }) : { valid: true, digest: null, issues: [] }
  const bindings = packetBinding(repository, contract, stage, receipts, inventoryRead.value, ownership.ownership, installation)
  const packet = dispatch.valid ? validators.validatePacketArtifact({ receipt: receipts, expected: bindings, readArtifact })
    : { valid: false, packetDigest: null, issues: [] }
  const captured = adaptCaptures({ receipts, stage, bindings, adapter: validators.adaptBrowserCapture })
  const model = modelRead.value ?? {}; const repositoryState = repositoryRead.value ?? {}
  const receiptValidation = validators.validateReceipts({ stage, receipts: captured.receipts, readArtifact })
  const evidence = createClosureEvidenceDigest({ stage, receipts: captured.receipts, identities: {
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
  } })
  const evidenceValid = evidence.valid && receiptValidation.valid && captured.issues.length === 0
    && repository.valid && ownership.valid && installation.valid && sourceOutcome.valid
  return [validators.validateContract(contract), sourceOutcome,
    validators.assessReadiness({ contract, stage: stage.id, sourceInventory: receipts.sourceInventory }),
    repository, dispatch, packet, { valid: captured.issues.length === 0, issues: captured.issues },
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
    { valid: modelRead.issues.length === 0, issues: modelRead.issues }, installation]
}
import { createClosureEvidenceDigest } from './closureEvidence.mjs'
import { validateDispatchBindings } from './receipts.mjs'
import { validatePersonalInstallationReceipt } from './installation.mjs'
