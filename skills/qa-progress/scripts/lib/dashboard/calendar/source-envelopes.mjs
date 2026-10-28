import { canonicalJson } from '../../../../../../lib/q4-workflow/evidence/codec.mjs'
import { normalizeSourceCoverage } from './coverage.mjs'

const withoutItems = source => Object.fromEntries(
  Object.entries(source).filter(([name]) => name !== 'items'),
)
const jsonValue = value => JSON.parse(JSON.stringify(value))
const encoded = value => canonicalJson(jsonValue(value))

function sourceConflict() {
  throw Object.assign(new Error('SOURCE_ID_CONFLICT'), { code: 'SOURCE_ID_CONFLICT' })
}

export function retainSourceEnvelope(db, source, coverageNormalizer = normalizeSourceCoverage) {
  const envelopeJson = encoded(withoutItems(source))
  const previous = db.prepare('SELECT * FROM retained_source_envelopes WHERE source_id = ?')
    .get(source.id)
  if (previous) {
    if (previous.source_path !== source.path || previous.source_sha256 !== source.sha256 ||
      previous.envelope_json !== envelopeJson) sourceConflict()
    return false
  }
  const coverageJson = encoded(coverageNormalizer(source))
  db.prepare('INSERT INTO retained_source_envelopes VALUES (?, ?, ?, ?, ?)')
    .run(source.id, source.path, source.sha256, envelopeJson, coverageJson)
  return true
}

export function readSourceEnvelopes(db) {
  return db.prepare('SELECT * FROM retained_source_envelopes ORDER BY source_id').all()
    .map(row => ({
      id: row.source_id,
      path: row.source_path,
      sha256: row.source_sha256,
      envelope: JSON.parse(row.envelope_json),
      coverage: JSON.parse(row.coverage_json),
    }))
}
