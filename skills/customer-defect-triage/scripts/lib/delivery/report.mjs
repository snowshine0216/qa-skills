import { join } from 'node:path'
import { sha256 } from '../sha256.mjs'
import { writeJson } from '../stage4/persist.mjs'
import { gateResult } from '../stage4/result.mjs'

export const DELIVERY_REPLAY_SCHEMA = 'customer-defect-triage/notification-delivery-replay/v1'

const outboxDocument = (replayed) => ({
  schemaVersion: 'customer-defect-triage/delivery-outbox/v1',
  items: replayed.outbox.items,
  unsummarizedActions: replayed.outbox.unsummarizedActions,
})

const inclusionDocument = (replayed) => ({
  schemaVersion: 'customer-defect-triage/inclusion-reconciliation/v1',
  inclusionReceipts: replayed.outbox.inclusionReceipts,
  unsummarizedActions: replayed.outbox.unsummarizedActions,
})

export const buildDeliveryResult = ({ replayed, commit, tree, deliveryOutboxSha256, inclusionReconciliationSha256 }) =>
  gateResult(commit, tree, DELIVERY_REPLAY_SCHEMA, {
    status: replayed.residualFindingCount === 0 ? 'green' : 'red',
    residualFindingCount: replayed.residualFindingCount,
    metrics: replayed.metrics,
    duplicateLogicalDeliveryCount: replayed.duplicateLogicalDeliveryCount,
    missingWeekendSummaryCount: replayed.missingWeekendSummaryCount,
    crossChannelReceiptLeakCount: replayed.crossChannelReceiptLeakCount,
    deliveryOutboxSha256,
    inclusionReconciliationSha256,
  })

export const writeDeliveryReport = async ({ replayed, outputDir, commit, tree }) => {
  const outbox = await writeJson(join(outputDir, 'delivery-outbox.json'), outboxDocument(replayed))
  const inclusion = await writeJson(join(outputDir, 'inclusion-reconciliation.json'), inclusionDocument(replayed))
  const document = buildDeliveryResult({
    replayed, commit, tree,
    deliveryOutboxSha256: sha256(outbox.bytes),
    inclusionReconciliationSha256: sha256(inclusion.bytes),
  })
  await writeJson(join(outputDir, 'result.json'), document)
  return document
}
