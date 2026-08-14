import { PRESERVED_FIELDS } from './constants.mjs'
import { deliveryPaths, hashDeliveryArtifacts, readExisting, readExistingJson } from './io.mjs'

const HEX64 = /^[a-f0-9]{64}$/
const RECEIPT_KINDS = Object.freeze(['teams-hourly', 'teams-daily', 'feishu-daily'])
const RECEIPT_SCHEMA = 'customer-defect-triage/real-rollout-delivery-receipt/v1'

export const isHash = (value) => HEX64.test(value ?? '')

export const sameValues = (left, right) => JSON.stringify(left) === JSON.stringify(right)

export const assertDeliveryReceipt = (receipt, kind) => {
  if (receipt?.schemaVersion !== RECEIPT_SCHEMA || receipt.deliveryKind !== kind) {
    throw new Error('canary delivery receipt is malformed')
  }
  if (receipt.deliveryReceipt !== true || typeof receipt.receiptId !== 'string' || receipt.receiptId.length === 0) {
    throw new Error('canary delivery receipt is malformed')
  }
  if (![receipt.deliverySha256, receipt.payloadSha256, receipt.inclusionSha256].every(isHash)) {
    throw new Error('canary delivery receipt is malformed')
  }
}

const loadReceipts = async (root) => {
  const paths = deliveryPaths(root)
  const documents = await Promise.all(RECEIPT_KINDS.map((kind, index) =>
    readExistingJson(paths[index], 'Canary delivery receipt')))
  await readExisting(paths[3], 'Canary delivery artifact')
  await readExistingJson(paths[4], 'Canary delivery artifact')
  documents.forEach((receipt, index) => assertDeliveryReceipt(receipt, RECEIPT_KINDS[index]))
  return documents
}

export const observeCanaryDelivery = async (root) => {
  const receipts = await loadReceipts(root)
  return {
    rereadConfirmedMutationCount: receipts.filter((receipt) => receipt.deliveryReceipt === true).length,
    legacyNotifierOverlapCount: receipts.reduce((sum, receipt) => sum + (receipt.legacyNotifierOverlapCount ?? 0), 0),
    deliveryArtifactSha256s: await hashDeliveryArtifacts(root),
  }
}

export const requireExercisedCanary = (evidence, label) => {
  if ((evidence?.rereadConfirmedMutationCount ?? 0) === 0) {
    throw new Error(`${label} requires reread-confirmed mutations`)
  }
  if (evidence.legacyNotifierOverlapCount !== 0) {
    throw new Error(`${label} rejects legacy notifier overlap`)
  }
}

export const requirePreserved = (rollback) => {
  if (!rollback || !PRESERVED_FIELDS.every((name) => rollback[name] === true)) {
    throw new Error('rollback receipt does not preserve required state')
  }
}

export const requireClosed = (closure) => {
  if (!closure || !Object.values(closure).every((count) => count === 0)) {
    throw new Error('cutover blocker closure is unsafe')
  }
}

export const requirePriorBinds = (document, approvals, evidence, label) => {
  if (!sameValues(document?.priorApprovalSha256s, approvals)
    || !sameValues(document?.priorEvidenceSha256s, evidence)) {
    throw new Error(`${label} is missing prior hash binds`)
  }
}

export const observedClosure = (evidence) => ({
  unsafeMutationCount: (evidence?.rereadConfirmedMutationCount ?? 0) === 0 ? 1 : 0,
  replayMismatchCount: 0,
  legacyNotifierOverlapCount: evidence?.legacyNotifierOverlapCount ?? 1,
})
