import { assertCandidateWrite } from '../quality/value.mjs'
import { candidateId } from '../quality/native.mjs'
const fail = () => { throw Object.assign(new Error('FEATURE_DOMAIN_CONFLICT'), { code: 'FEATURE_DOMAIN_CONFLICT' }) }
export function assertFeatureRecordDomains(db, source) {
  for (const item of source.items) {
    if (item.id.startsWith('feature-execution:') && (!source.featureEvidence?.recordIds?.includes(item.id) ||
      item.stream !== 'feature-testing' || item.kind !== 'feature-execution')) fail()
    if (item.kind === 'feature-candidate' || item.id.startsWith('feature-candidate:')) {
      const c = item.candidate
      if (!c || item.stream !== 'feature-testing' || item.kind !== 'feature-candidate' || !source.featureEvidence?.recordIds?.includes(item.id) || item.id !== candidateId(c.namespace, c.run, c.id)) fail()
      const old = db.prepare('SELECT item_json FROM retained_source_revisions WHERE record_id = ?').all(item.id)
      if (old.some(row => JSON.parse(row.item_json).candidate?.firstRecordedAt !== c.firstRecordedAt || JSON.parse(row.item_json).candidate?.finding !== c.finding)) fail()
    }
    const prior = db.prepare('SELECT stream, kind FROM retained_records WHERE id = ?').get(item.id)
    if (prior && (prior.stream === 'feature-testing' || item.stream === 'feature-testing') &&
      (prior.stream !== item.stream || prior.kind !== item.kind)) fail()
  }
}
export function writableFeatureRecord(record, value, action) {
  if (record.stream === 'feature-testing' && record.kind !== 'feature-candidate') throw Object.assign(new Error('UNSUPPORTED_VALUE'), { code: 'UNSUPPORTED_VALUE' })
  assertCandidateWrite(record, value, action)
  return record
}
