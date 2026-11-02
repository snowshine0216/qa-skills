const fail = () => { throw Object.assign(new Error('FEATURE_DOMAIN_CONFLICT'), { code: 'FEATURE_DOMAIN_CONFLICT' }) }
export function assertFeatureRecordDomains(db, source) {
  for (const item of source.items) {
    if (item.id.startsWith('feature-execution:') && (!source.featureEvidence?.recordIds?.includes(item.id) ||
      item.stream !== 'feature-testing' || item.kind !== 'feature-execution')) fail()
    const prior = db.prepare('SELECT stream, kind FROM retained_records WHERE id = ?').get(item.id)
    if (prior && (prior.stream === 'feature-testing' || item.stream === 'feature-testing') &&
      (prior.stream !== item.stream || prior.kind !== item.kind)) fail()
  }
}
export function writableFeatureRecord(record) {
  if (record.stream === 'feature-testing') throw Object.assign(new Error('UNSUPPORTED_VALUE'), { code: 'UNSUPPORTED_VALUE' })
  return record
}
