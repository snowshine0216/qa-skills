const conflict = () => { throw Object.assign(new Error('RCA_DOMAIN_CONFLICT'), { code: 'RCA_DOMAIN_CONFLICT' }) }
export function assertRcaRecordDomains(db, source) {
  for (const item of source.items) {
    if (item.id.startsWith('rca-candidate:') && (item.stream !== 'rca' || item.kind !== 'rca-candidate')) conflict()
    const retained = db.prepare('SELECT stream, kind FROM retained_records WHERE id = ?').get(item.id)
    if (!retained || (retained.stream !== 'rca' && item.stream !== 'rca')) continue
    if (retained.stream !== item.stream || retained.kind !== item.kind) conflict()
  }
}
export function writableRcaRecord(record) {
  if (record.stream === 'rca') throw Object.assign(new Error('UNSUPPORTED_VALUE'), { code: 'UNSUPPORTED_VALUE' })
  return record
}
