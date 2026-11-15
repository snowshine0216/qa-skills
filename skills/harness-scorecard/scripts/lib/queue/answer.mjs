// A queue answer from the dashboard → validated corrections. Pure. The browser sends only
// { itemId, answer, reason }; the corrections are derived here from the live queue, so a page
// can never write an arbitrary correction.
import { validateCorrection } from '../ledger/corrections.mjs'
import { correctionsForAnswer, reviewQueue } from './reviewQueue.mjs'

const fail = (status, error) => ({ ok: false, status, error })

export const answerToCorrections = ({ rows, body, now, newId }) => {
  const item = reviewQueue(rows).find((i) => i.id === body?.itemId)
  if (!item) return fail(404, 'QUEUE_ITEM_NOT_FOUND')
  if (typeof body.reason !== 'string' || !body.reason.trim()) return fail(400, 'REASON_REQUIRED')
  const changes = correctionsForAnswer(item, body.answer)
  if (!changes) return fail(400, 'ANSWER_NOT_OFFERED')
  const corrections = changes.map((c) => ({ id: newId(), rowId: item.rowId, field: c.field, from: null, to: c.to, reason: body.reason.trim(), actor: 'owner', at: now() }))
  const invalid = corrections.flatMap((c) => validateCorrection(c).errors)
  return invalid.length ? fail(400, 'INVALID_CORRECTION') : { ok: true, corrections }
}
