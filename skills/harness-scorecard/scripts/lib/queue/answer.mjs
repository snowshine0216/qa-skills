// A queue answer from the dashboard → validated corrections. Pure. The browser sends only
// { itemId | itemIds, answer, reason }; the corrections are derived here from the live queue, so a
// page can never write an arbitrary correction. A bulk answer (itemIds) is all or nothing.
// An item may cover several rows (a prod-call question covers every call of its TC).
import { validateCorrection } from '../../../../../lib/scorecard-ledger/corrections.mjs'
import { cleanFreeText, FREE_TEXT_MAX_CHARS } from '../../../../../lib/scorecard-ledger/freeText.mjs'
import { isBadTypedKey, MATCH_KIND } from './matchItems.mjs'
import { correctionsForAnswer, reviewQueue } from './reviewQueue.mjs'

const MAX_ITEMS = 500
const fail = (status, error) => ({ ok: false, status, error })

const requestedIds = (body) => {
  if (Array.isArray(body?.itemIds)) return body.itemIds.length > 0 && body.itemIds.length <= MAX_ITEMS ? body.itemIds : null
  return typeof body?.itemId === 'string' ? [body.itemId] : null
}

const correctionsFor = (item, changes, { reason, now, newId }) =>
  (item.rowIds ?? [item.rowId]).flatMap((rowId) =>
    changes.map((c) => ({ id: newId(), rowId, field: c.field, from: null, to: c.to, reason, actor: 'owner', at: now() })))

// A reason is the text of a correction, so an offered answer that records nothing (Retry on a
// label write) needs none; every other answer, offered or not, still needs one first. It is the
// owner's free text, cleaned and capped like a note.
const recordsNothing = (changes) => changes.every((c) => Array.isArray(c) && c.length === 0)
const reasonOf = (body) => (typeof body.reason === 'string' ? cleanFreeText(body.reason) : '')

// A malformed "Another key" on a match card gets its own code, so the page can say why.
const notOffered = (items, answer) =>
  (items.every((i) => i.kind === MATCH_KIND) && isBadTypedKey(answer) ? 'INVALID_JIRA_KEY' : 'ANSWER_NOT_OFFERED')

// tracked: the tracked Feature delivery releases or null (L2: a removed release's card cannot be answered).
// → { ok: true, corrections, items } (items: the live queue items answered) | { ok: false, status, error }.
export const answerToCorrections = ({ rows, body, now, newId, asOf = null, jiraWrites = [], codebook = null, tracked = null }) => {
  const ids = requestedIds(body)
  if (!ids) return fail(400, 'ITEMS_REQUIRED')
  const queue = new Map(reviewQueue(rows, { asOf, jiraWrites, codebook, tracked }).map((i) => [i.id, i]))
  const items = ids.map((id) => queue.get(id))
  if (items.some((i) => !i)) return fail(404, 'QUEUE_ITEM_NOT_FOUND')
  const changes = items.map((item) => correctionsForAnswer(item, body.answer))
  const reason = reasonOf(body)
  if (!recordsNothing(changes) && !reason) return fail(400, 'REASON_REQUIRED')
  if (reason.length > FREE_TEXT_MAX_CHARS) return fail(400, 'REASON_TOO_LONG')
  if (changes.some((c) => !c)) return fail(400, notOffered(items, body.answer))
  const corrections = items.flatMap((item, i) => correctionsFor(item, changes[i], { reason, now, newId }))
  const invalid = corrections.flatMap((c) => validateCorrection(c).errors)
  return invalid.length ? fail(400, 'INVALID_CORRECTION') : { ok: true, corrections, items }
}
