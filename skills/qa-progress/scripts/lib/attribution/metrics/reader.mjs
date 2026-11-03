import { authoritativeInstant } from '../../dashboard/calendar/proof-time.mjs'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { validateDocument } from '../../../../../../lib/q4-workflow/evidence/records.mjs'
import { assertNoLinks, assertSafeContent, safeId } from '../../../../../../lib/q4-workflow/evidence/safety.mjs'
import { assertOwnerAnswer } from '../../confirm/reviewer.mjs'
import { sha256 } from '../../dashboard/source.mjs'
export function readAnswerDocuments(root) {
  const documents = [], gaps = []
  if (!root) return { documents, gaps: [{ code: 'ATTRIBUTION_LEDGER_UNAVAILABLE' }] }
  const read = id => {
    const path = assertNoLinks(join(root, `${safeId(id)}.json`))
    let bytes
    try { bytes = readFileSync(path) } catch (error) {
      if (error.code !== 'ENOENT') throw error
      gaps.push({ code: 'ATTRIBUTION_HISTORY_MISSING', key: id }); return null
    }
    const doc = validateDocument(JSON.parse(bytes), id); assertSafeContent(doc)
    documents.push({ id, bytes: bytes.toString('utf8'), sha256: sha256(bytes), originalPath: path })
    return doc
  }
  for (const family of ['ai-label-confirmations','ai-close-confirmations']) {
    const index = read(`qp-index-${family}`)
    for (const id of index?.history.at(-1)?.snapshot.entries ?? []) read(id)
  }
  // A changed dependency never becomes a partially accepted answer snapshot.
  if (documents.some(doc => sha256(readFileSync(assertNoLinks(doc.originalPath))) !== doc.sha256)) throw new Error('ATTRIBUTION_LEDGER_CHANGED')
  return { documents, gaps }
}
export function acceptedAnswers(documents, reviewer) {
  const confirmations = [], gaps = []
  for (const document of documents) {
    const doc = validateDocument(JSON.parse(document.bytes), document.id)
    if (!['qa-progress-ai-label-confirmation','qa-progress-ai-close-confirmation'].includes(doc.kind)) continue
    for (const entry of doc.history) {
      try {
        if (`qa-progress-${entry.snapshot.type}` !== doc.kind) throw new Error('ATTRIBUTION_FAMILY_INVALID')
        assertOwnerAnswer(entry.snapshot, reviewer)
        if (authoritativeInstant(entry.recordedAt) == null) throw new Error('ATTRIBUTION_ANSWER_TIME_UNPROVEN')
        confirmations.push(entry)
      } catch { gaps.push({ code: 'ATTRIBUTION_ANSWER_UNPROVEN', key: document.id,
        recordedAt: entry.recordedAt, revisionId: entry.revisionId, predecessor: entry.predecessor,
        answer: entry, document: { id: document.id, sha256: document.sha256 } }) }
    }
  }
  return { confirmations, gaps }
}
