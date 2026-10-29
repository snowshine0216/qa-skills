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

function knownPairs(db, sourceId) {
  return db.prepare(`SELECT source_path, source_sha256 FROM retained_source_envelopes
    WHERE source_id = ? UNION SELECT source_path, source_sha256 FROM retained_source_revisions
    WHERE source_id = ?`).all(sourceId, sourceId)
}

const samePair = (row, source) => row.source_path === source.path &&
  row.source_sha256 === source.sha256

export function retainSourceEnvelope(db, source, coverageNormalizer = normalizeSourceCoverage) {
  const envelopeJson = encoded(withoutItems(source))
  const pairs = knownPairs(db, source.id)
  if (pairs.length && !pairs.some(row => samePair(row, source))) sourceConflict()
  const previous = db.prepare(`SELECT * FROM retained_source_envelopes
    WHERE source_id = ? AND source_path = ? AND source_sha256 = ?`)
    .get(source.id, source.path, source.sha256)
  if (previous) {
    if (previous.envelope_json !== envelopeJson) sourceConflict()
    return false
  }
  const coverageJson = encoded(coverageNormalizer(source))
  db.prepare(`INSERT INTO retained_source_envelopes
    (source_id, source_path, source_sha256, envelope_json, coverage_json) VALUES (?, ?, ?, ?, ?)`)
    .run(source.id, source.path, source.sha256, envelopeJson, coverageJson)
  return true
}

export function readSourceEnvelopes(db) {
  return db.prepare(`SELECT * FROM retained_source_envelopes
    ORDER BY source_id, source_path, source_sha256`).all()
    .map(row => ({
      id: row.source_id,
      path: row.source_path,
      sha256: row.source_sha256,
      envelope: JSON.parse(row.envelope_json),
      coverage: JSON.parse(row.coverage_json),
    }))
}
