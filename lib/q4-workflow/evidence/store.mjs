import { mkdirSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { canonicalJson, digestBytes } from './codec.mjs'
import { assertNoLinks, resolveEvidenceRoot, safeId } from './safety.mjs'
import { appendRecord, validateDocument } from './records.mjs'
import { publishAtomic, withStoreLock } from './atomic.mjs'

export function createEvidenceStore(options = {}) {
  const root = resolveEvidenceRoot(options)
  mkdirSync(root, { recursive: true, mode: 0o700 })
  const pathFor = id => assertNoLinks(join(root, safeId(id) + '.json'))
  const load = id => {
    try { return validateDocument(JSON.parse(readFileSync(pathFor(id), 'utf8')), id) }
    catch (error) { if (error.code === 'ENOENT') return null; throw error }
  }
  const read = async (id, { revision } = {}) => {
    const document = load(id)
    if (!document) return null
    const record = revision ? document.history.find(item => item.revisionId === revision) : document.history.at(-1)
    if (!record) throw new Error('REVISION_NOT_FOUND')
    return { ...record, history: document.history, receipt: { status: 'saved', verified: true,
      id, revisionId: record.revisionId, digest: record.digest, bytesDigest: digestBytes(readFileSync(pathFor(id))) } }
  }
  const append = async request => withStoreLock(root, () => {
    for (const file of readdirSync(root).filter(name => name.endsWith('.json'))) {
      const otherId = file.slice(0, -5)
      if (otherId !== request.id && load(otherId).history.some(record => record.sourceKey === request.sourceKey)) {
        throw new Error('IDENTITY_CONFLICT')
      }
    }
    const result = appendRecord(load(request.id), request)
    const path = pathFor(request.id)
    const bytesDigest = result.replay ? digestBytes(readFileSync(path)) :
      publishAtomic(path, canonicalJson(result.document), options.fault)
    return { ...structuredClone(result.record), history: structuredClone(result.document.history), receipt: {
      status: 'saved', verified: true, id: request.id, revisionId: result.record.revisionId,
      digest: result.record.digest, bytesDigest, replay: result.replay } }
  }, options.lock)
  return { read, append }
}
