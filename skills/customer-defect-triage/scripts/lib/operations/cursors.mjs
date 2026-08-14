import { deepFreeze } from '../observation/schema.mjs'

export const SOURCE_CURSOR_SCHEMA = 'customer-defect-triage/source-cursor/v1'
export const DELIVERY_CURSOR_SCHEMA = 'customer-defect-triage/delivery-cursor/v1'

export const createSourceCursor = (watermark) => deepFreeze({
  schemaVersion: SOURCE_CURSOR_SCHEMA, watermark,
})

export const createDeliveryCursor = (watermark) => deepFreeze({
  schemaVersion: DELIVERY_CURSOR_SCHEMA, watermark,
})

export const advanceSourceCursor = ({ cursor, write } = {}) => {
  if (!write?.durable || !write.cursor) return cursor
  return deepFreeze({ ...cursor, ...write.cursor })
}

export const advanceDeliveryCursor = ({ cursor, receipt } = {}) => {
  if (!receipt?.durable || !receipt.cursor) return cursor
  return deepFreeze({ ...cursor, ...receipt.cursor })
}
