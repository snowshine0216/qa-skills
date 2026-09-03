import { NULL_USER_FIELDS } from './schema.mjs'
import { deriveItemStatus } from './status.mjs'
import { stampEnvelope } from './envelope.mjs'
import { bindingsMatch } from './digest.mjs'

const INVALID_LABEL = '#INVALID_LABEL'

export function choiceIdFromLabel(item, label) {
  if (label == null || label === '') return null
  const match = (item.choices || []).find((choice) => choice.label === label)
  return match ? match.choice_id : INVALID_LABEL
}

function extrasFromAnswer(answer = {}) {
  return {
    other_payload: answer.other_payload ?? null,
    reject_reason_kind: answer.reject_reason_kind ?? null,
    split_coordinates: answer.split_coordinates ?? null,
    correction_hint: answer.correction_hint ?? null,
  }
}

function withAnswer(item, answer, { env, now, transport }) {
  if (!answer || !answer.selected_choice_id) {
    return { ...item, ...NULL_USER_FIELDS, status: deriveItemStatus({ ...item, ...NULL_USER_FIELDS }) }
  }
  const extras = extrasFromAnswer(answer)
  const envelope = stampEnvelope({
    env,
    now,
    choiceId: answer.selected_choice_id,
    extras,
    transport,
  })
  const next = {
    ...item,
    selected_choice_id: answer.selected_choice_id,
    other_payload: answer.selected_choice_id === 'other' ? extras.other_payload : null,
    reject_reason_kind: answer.selected_choice_id === 'reject_question' ? extras.reject_reason_kind : null,
    split_coordinates: answer.selected_choice_id === 'reject_question' ? extras.split_coordinates : null,
    correction_hint: answer.selected_choice_id === 'reject_question' ? extras.correction_hint : null,
    ...envelope,
  }
  return { ...next, status: deriveItemStatus(next) }
}

function isAcceptedNotApplicable(item) {
  if (item.implicated_property !== 'applicability' || item.status !== 'accepted') return false
  const choice = (item.choices || []).find((entry) => entry.choice_id === item.selected_choice_id)
  return choice?.closing_value?.decision === 'not_applicable' || choice?.impact === 'not_applicable'
}

function vacatedClaimKeys(items) {
  return new Set(items.filter(isAcceptedNotApplicable).map((item) => item.claim_key))
}

function applyVacation(items) {
  const vacated = vacatedClaimKeys(items)
  return items.map((item) => {
    if (!vacated.has(item.claim_key) || item.implicated_property === 'applicability') return item
    return { ...item, status: deriveItemStatus(item, { vacated: true }) }
  })
}

function applyStale(items, currentPacket) {
  if (!currentPacket) return items
  const currentById = new Map((currentPacket.items || []).map((item) => [item.question_id, item]))
  return items.map((item) => {
    const current = currentById.get(item.question_id)
    if (!current || item.status !== 'accepted') return item
    if (bindingsMatch(item, current)) return item
    return {
      ...item,
      status: deriveItemStatus(item, { previousStatus: 'accepted', bindingsMatch: false }),
    }
  })
}

export function applyClarificationAnswers(packet, answers, {
  env,
  now,
  transport,
  currentPacket = null,
} = {}) {
  const byId = new Map((answers || []).map((answer) => [answer.question_id, answer]))
  const applied = (packet.items || []).map((item) => (
    withAnswer(item, byId.get(item.question_id), { env, now, transport })
  ))
  const withVacation = applyVacation(applied)
  const withStale = applyStale(withVacation, currentPacket)
  const closed = withStale.every((item) => item.status === 'accepted' || item.status === 'vacated')
  return { items: withStale, closed }
}

const SELECTED_FINGERPRINT_KEYS = Object.freeze([
  'selected_choice_id',
  'other_payload',
  'reject_reason_kind',
  'split_coordinates',
  'correction_hint',
])

function selectedFingerprint(record = {}) {
  return Object.fromEntries(
    SELECTED_FINGERPRINT_KEYS.map((key) => [key, record[key] ?? null]),
  )
}

export function selectedFromAnswers(answers) {
  return Object.fromEntries(
    (answers || [])
      .filter((answer) => answer.selected_choice_id)
      .map((answer) => [answer.question_id, selectedFingerprint(answer)]),
  )
}

export function selectedByQuestionId(items) {
  return selectedFromAnswers(items)
}
