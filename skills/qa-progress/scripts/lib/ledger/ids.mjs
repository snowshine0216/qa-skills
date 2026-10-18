import { digestValue } from '../../../../../lib/q4-workflow/evidence/codec.mjs'

// Store ids must be short opaque safe ids; the readable identity stays in sourceKey.
const opaqueId = (prefix, identity) => `${prefix}-${digestValue(identity).slice(0, 40)}`

export const eventRecordId = sourceKey => opaqueId('qp-event', sourceKey)
export const inventoryRecordId = inventoryKey => opaqueId('qp-inventory', inventoryKey)
export const receiptRecordId = (inventoryKey, runId) => opaqueId('qp-receipt', { inventoryKey, runId })

export const inventoryKeyOf = ({ sourceId, selection }) =>
  selection.release ? `${sourceId}:release:${selection.release}` : sourceId

export const runIdOf = request => `run-${digestValue({ operation: 'collect', now: request.now,
  sources: request.sources, periodStart: request.periodStart }).slice(0, 24)}`
