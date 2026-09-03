import { REJECT_REASON_KINDS } from './schema.mjs'
import { validateOtherPayload } from './grammars.mjs'

export function normalizeEnvelopeText(value) {
  return String(value ?? '').normalize('NFC').trim().replace(/\s+/g, ' ')
}

function isUtcIso8601(value) {
  if (typeof value !== 'string') return false
  if (!Number.isFinite(Date.parse(value))) return false
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/.test(value)
}

function envelopeComplete(item) {
  return Boolean(
    normalizeEnvelopeText(item.decision_basis)
    && normalizeEnvelopeText(item.responder)
    && normalizeEnvelopeText(item.role)
    && isUtcIso8601(item.answered_at),
  )
}

function choiceExists(item, selected) {
  return (item.choices || []).some((choice) => choice.choice_id === selected)
}

function rejectStatus(item, envelopeOk) {
  if (!envelopeOk) return 'invalid'
  if (!REJECT_REASON_KINDS.includes(item.reject_reason_kind)) return 'invalid'
  if (item.reject_reason_kind === 'must_split') {
    if (!Array.isArray(item.split_coordinates) || item.split_coordinates.length === 0) return 'invalid'
  }
  return 'rejected_question'
}

export function deriveItemStatus(item = {}, context = {}) {
  if (context.vacated) return 'vacated'
  if (context.previousStatus === 'accepted' && context.bindingsMatch === false) return 'stale'
  const selected = item.selected_choice_id
  if (!selected) return 'open'
  const envelopeOk = envelopeComplete(item)
  if (selected === 'unknown') return envelopeOk ? 'unknown' : 'invalid'
  if (selected === 'reject_question') return rejectStatus(item, envelopeOk)
  if (!choiceExists(item, selected)) return 'invalid'
  if (selected === 'other' && !validateOtherPayload(item.implicated_property, item.other_payload).ok) {
    return 'invalid'
  }
  if (!envelopeOk) return 'invalid'
  if (context.bindingsMatch === false) return 'stale'
  return 'accepted'
}
