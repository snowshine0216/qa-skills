export const SOURCE_RECEIPT_SCHEMA_VERSION = 'customer-defect-trends-source-receipt/v1'

const isoNow = () => new Date().toISOString()

export function jiraSourceReceipt({
  kind,
  key = null,
  pageCount = null,
  itemCount,
  retrievedAt,
  now = isoNow,
} = {}) {
  return {
    schemaVersion: SOURCE_RECEIPT_SCHEMA_VERSION,
    kind,
    key,
    complete: true,
    pageCount,
    itemCount,
    retrievedAt: retrievedAt ?? now(),
    failure: null,
  }
}

export function optionalSourceReceipt({
  name = null,
  ok,
  failure = null,
  previousEvidence,
  now = isoNow,
} = {}) {
  void previousEvidence
  const complete = ok === true
  return {
    schemaVersion: SOURCE_RECEIPT_SCHEMA_VERSION,
    kind: 'optional-source',
    key: null,
    name,
    complete,
    pageCount: null,
    itemCount: 0,
    retrievedAt: now(),
    failure: complete ? null : (failure ?? { status: 'unknown' }),
    current: complete ? null : { status: 'unknown' },
  }
}
