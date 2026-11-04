// M4: a saved correction whose source raw value changed since (record-conflict.mjs) needs the owner again.
export const staleCorrections = records => records.filter(record => record?.conflict?.active).map(record => ({
  recordId: record.id, key: record.key, stream: record.stream, kind: record.kind, reason: record.conflict.reason,
  baselineRawValue: record.conflict.baselineRawValue ?? null, rawValue: record.conflict.rawValue ?? null,
  effectiveValue: record.conflict.effectiveValue ?? null }))
