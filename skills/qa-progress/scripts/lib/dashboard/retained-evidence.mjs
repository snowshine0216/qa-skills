import { queryIndex } from './query.mjs'
import { withRecordReadSnapshot } from './record-read-snapshot.mjs'
import { readSourceEnvelopes } from './calendar/source-envelopes.mjs'

export function evidenceSources(options) {
  let indexed = []
  try { indexed = queryIndex(options).sources }
  catch {}
  if (!options.appDbPath) return indexed
  const retained = withRecordReadSnapshot(options.appDbPath, readSourceEnvelopes)
    .map(source => ({ ...source.envelope, id: source.id, path: source.path, sha256: source.sha256 }))
  return [...indexed, ...retained.filter(source => !indexed.some(item => item.id === source.id &&
    item.path === source.path && item.sha256 === source.sha256))]
}

export function selectedEvidence(url, options) {
  const candidates = evidenceSources(options).filter(item => item.id === url.searchParams.get('id'))
  const path = url.searchParams.get('sourcePath')
  const hash = url.searchParams.get('sourceSha256')
  if (path != null || hash != null) return candidates.find(item => item.path === path && item.sha256 === hash)
  return candidates[0]
}
