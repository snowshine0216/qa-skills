import { createClosureEvidenceDigest } from './closureEvidence.mjs'
import { validateDispatchBindings } from './receipts.mjs'
import { validatePersonalInstallationReceipt } from './installation.mjs'
import { validateEvidenceLineage as validateLineage } from './evidenceLineage.mjs'
import { readEvidenceLineageState as readRuntimeLineageState } from './runtime.mjs'
import { evaluateStage5FulfillmentEvidence } from './stage5Fulfillment.mjs'
import { evaluateStage6FulfillmentEvidence } from './stage6Fulfillment.mjs'
import { evaluateStage7LedgerEvidence } from './stage7Ledger.mjs'

async function loadInstallation({ contract, receipts, readArtifact, installationReaders, validators }) {
  if (!contract.personalRepository) return { valid: true, digest: null, issues: [] }
  const validate = validators.validatePersonalInstallationReceipt ?? validatePersonalInstallationReceipt
  return validate({
    declaration: contract.personalRepository, receipt: receipts.personalInstallation, readArtifact,
    readers: installationReaders,
  })
}

async function loadLineageRuntime({ v2, receipts, readArtifact, repositoryRoot, inventoryRead, installation, stage, validators, readEvidenceLineageState }) {
  const gate = await import('./gateClosure.mjs')
  const loadedLineage = v2 ? gate.readLineageArtifacts(receipts.evidenceLineage, readArtifact) : null
  const inventoryResult = v2 ? gate.lineageInventories(receipts.evidenceLineage, loadedLineage)
    : { inventoriesByDigest: new Map(), issues: [] }
  const inventoriesByDigest = inventoryResult.inventoriesByDigest
  const baselineInventory = v2 ? inventoriesByDigest.get(receipts.evidenceLineage.baseline?.inventoryDigest) : null
  const reader = readEvidenceLineageState ?? readRuntimeLineageState
  const lineageRuntimeRead = v2 ? await gate.readRuntimeValue(reader, {
    repositoryRoot, evidenceLineage: receipts.evidenceLineage, baselineInventory,
    currentInventory: inventoryRead.value, inventoriesByDigest, stage,
    virtualInputs: { 'personal-installation': installation.digest }, readEvidenceArtifact: readArtifact,
  }, 'LINEAGE_RUNTIME_UNAVAILABLE') : null
  return { loadedLineage, inventoryResult, lineageRuntimeRead }
}

export async function collectClosureContext({ contract, stage, receipts, sourceOutcome, readArtifact,
  readRepositoryBytes, repositoryRoot, collectCurrentInventory, readRepositoryState, readModelState,
  readEvidenceLineageState, readText, installationReaders, validators }) {
  const gate = await import('./gateClosure.mjs')
  const [inventoryRead, repositoryRead, modelRead] = await Promise.all([
    gate.readRuntimeValue(collectCurrentInventory, { repositoryRoot }, 'CURRENT_INVENTORY_UNAVAILABLE'),
    gate.readRuntimeValue(readRepositoryState, { repositoryRoot, receipt: receipts, contract }, 'CURRENT_TOPOLOGY_UNAVAILABLE'),
    gate.readRuntimeValue(readModelState, { repositoryRoot, receipt: receipts, contract, readText }, 'CURRENT_MODEL_STATE_UNAVAILABLE'),
  ])
  const repository = validators.verifyRepositoryBindings({ contract, stage, readRepositoryBytes })
  const ownership = validators.validateOwnershipEvidence({ contract, stage, receipts, currentInventory: inventoryRead.value })
  const dispatch = (validators.validateDispatchBindings ?? validateDispatchBindings)({
    contract, stage, receipts, repository, model: modelRead.value })
  const installation = await loadInstallation({ contract, receipts, readArtifact, installationReaders, validators })
  const v2 = receipts.evidenceLineage?.schema === 'cdt-evidence-lineage/v2'
  const lineageRuntime = await loadLineageRuntime({
    v2, receipts, readArtifact, repositoryRoot, inventoryRead, installation, stage, validators, readEvidenceLineageState,
  })
  const bindings = gate.packetBinding(repository, contract, stage, receipts, inventoryRead.value, ownership.ownership, installation)
  const packet = dispatch.valid ? validators.validatePacketArtifact({ receipt: receipts, expected: bindings, readArtifact })
    : { valid: false, packetDigest: null, issues: [] }
  const captured = v2 ? { receipts, issues: [] }
    : gate.adaptCaptures({ receipts, stage, bindings, adapter: validators.adaptBrowserCapture })
  const lineage = v2 ? gate.validateLineageClosure({ evidenceLineage: receipts.evidenceLineage, stage,
    runtime: lineageRuntime.lineageRuntimeRead.value, readArtifact, loadedArtifacts: lineageRuntime.loadedLineage,
    preliminaryIssues: lineageRuntime.inventoryResult.issues,
    validateEvidenceLineage: validators.validateEvidenceLineage ?? validateLineage }) : null
  return {
    contract, stage, receipts, sourceOutcome, validators, readArtifact, readRepositoryBytes, captured, lineage, bindings, packet,
    inventoryRead, repositoryRead, modelRead, lineageRuntimeRead: lineageRuntime.lineageRuntimeRead, installation,
    repository, ownership, dispatch, model: modelRead.value ?? {}, repositoryState: repositoryRead.value ?? {},
  }
}

function closureEvidence(context) {
  const { stage, receipts, packet, bindings, lineage, captured, validators, readArtifact, readRepositoryBytes } = context
  const effectiveReceipts = lineage?.receipts ?? captured.receipts
  const receiptValidation = validators.validateReceipts({ stage, receipts: effectiveReceipts, readArtifact,
    readRepositoryBytes, lineage: lineage?.lineage })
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
  const fulfillment = String(stage?.id) === '7'
    ? evaluateStage7LedgerEvidence({ stage, receipts: effectiveReceipts, readArtifact })
    : String(stage?.id) === '6'
      ? evaluateStage6FulfillmentEvidence({ stage, receipts: effectiveReceipts, readArtifact })
      : evaluateStage5FulfillmentEvidence({ stage, receipts: effectiveReceipts, readArtifact })
  return { effectiveReceipts, receiptValidation, evidence, fulfillment }
}

export function closureValidationOutcomes(context) {
  const { contract, stage, receipts, sourceOutcome, validators, captured, lineage, inventoryRead, repositoryRead,
    modelRead, lineageRuntimeRead, installation, repository, ownership, dispatch, packet, model, repositoryState } = context
  const { receiptValidation, evidence, fulfillment } = closureEvidence(context)
  const evidenceValid = evidence.valid && receiptValidation.valid && captured.issues.length === 0
    && (!lineage || lineage.valid) && repository.valid && ownership.valid && installation.valid && sourceOutcome.valid
    && fulfillment.valid
  const outcomes = [validators.validateContract(contract), sourceOutcome,
    validators.assessReadiness({ contract, stage: stage.id, sourceInventory: receipts.sourceInventory }),
    repository, dispatch, packet, { valid: captured.issues.length === 0, issues: captured.issues },
    ...(lineage ? [lineage] : []),
    receiptValidation, ownership,
    validators.validateModelPolicy({ requested: contract.modelPolicy, configured: model.configured,
      loaded: model.loaded, resolved: model.resolved, fallback: contract.modelPolicy?.fallback, retry: model.retry }),
    validators.validateTopology({ expected: { ...context.bindings.topology,
      defaultBranch: repositoryState.defaultBranch, protectedBranches: repositoryState.protectedBranches }, actual: repositoryState.actual }),
    evidence, fulfillment,
    validators.validateApproval({ approval: receipts.approval, evidenceDigest: evidence.digest, evidenceValid, stage }),
    { valid: inventoryRead.issues.length === 0, issues: inventoryRead.issues },
    { valid: repositoryRead.issues.length === 0, issues: repositoryRead.issues },
    ...(lineageRuntimeRead ? [{ valid: lineageRuntimeRead.issues.length === 0, issues: lineageRuntimeRead.issues }] : []),
    { valid: modelRead.issues.length === 0, issues: modelRead.issues }, installation]
  Object.defineProperty(outcomes, 'acceptedLimitations', {
    value: receiptValidation.acceptedLimitations ?? [], enumerable: false,
  })
  return outcomes
}
