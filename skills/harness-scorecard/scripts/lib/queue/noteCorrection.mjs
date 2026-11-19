// A note from a units panel → one corrections.jsonl line (SPEC-unit-details §2.1). Pure. The note is
// the owner's free text for later error analysis: field `note`, never a fact or a verdict, so
// applyCorrections keeps it apart and no number moves. The row must be in the ledger.
import { NOTE_MAX_CHARS } from '../../../../../lib/scorecard-ledger/corrections.mjs'

const fail = (status, error) => ({ ok: false, status, error })
// The part of the row a note is about (a contract TC id), so it shows under that unit only.
const DETAIL = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/
// Line breaks and tabs stay; every other control character (C0, DEL, C1) and every bidi, zero-width or
// line/paragraph separator mark is dropped, so the file and terminal output read as they look.
const DROPPED = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g
const clean = (text) => text.replace(/\r\n?/g, '\n').replace(DROPPED, '').trim()

// body: { note: { rowId, text } } → { ok: true, correction } | { ok: false, status, error }
export const noteToCorrection = ({ rows, body, now, newId }) => {
  const { rowId, text, detail } = body?.note ?? {}
  if (typeof rowId !== 'string' || typeof text !== 'string') return fail(400, 'NOTE_REQUIRED')
  if (detail !== undefined && detail !== null && !(typeof detail === 'string' && DETAIL.test(detail))) return fail(400, 'NOTE_DETAIL_INVALID')
  const note = clean(text)
  if (!note) return fail(400, 'NOTE_REQUIRED')
  if (note.length > NOTE_MAX_CHARS) return fail(400, 'NOTE_TOO_LONG')
  if (!rows.some((r) => r.id === rowId)) return fail(404, 'UNKNOWN_ROW')
  return { ok: true, correction: { id: newId(), rowId, field: 'note', note, ...(detail ? { detail } : {}), actor: 'owner', at: now() } }
}
