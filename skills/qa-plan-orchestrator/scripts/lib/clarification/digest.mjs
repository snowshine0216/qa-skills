import { createHash } from 'node:crypto'
import { MACHINE_OWNED_KEYS } from './schema.mjs'
import { canonicalJson } from './identity.mjs'

function sha256Hex(value) {
  return createHash('sha256').update(canonicalJson(value)).digest('hex')
}

function machineOwnedItem(item = {}) {
  return Object.fromEntries(MACHINE_OWNED_KEYS.map((key) => [key, item[key]]))
}

export function questionSidePacket(packet = {}) {
  return {
    schema_version: packet.schema_version,
    feature_id: packet.feature_id,
    asked_at: packet.asked_at,
    items: (packet.items || []).map(machineOwnedItem),
  }
}

export function packetDigest(packet) {
  return sha256Hex(questionSidePacket(packet))
}

export function rowFingerprint(item = {}) {
  return sha256Hex({
    claim_key: item.claim_key,
    choices: (item.choices || []).map((choice) => choice.choice_id),
    evidence: (item.evidence_refs || []).map((ref) => ref.sha256),
    implicated_property: item.implicated_property,
    question_id: item.question_id,
    question_text: item.question_text,
  })
}

export function liveRowFingerprint({ question_id, implicated_property, question_text } = {}) {
  return `${question_id}|${implicated_property}|${question_text}`
}

export function emittedRowFingerprint(item = {}) {
  return liveRowFingerprint({
    question_id: item.question_id,
    implicated_property: item.implicated_property,
    question_text: item.question_text,
  })
}

export function evidenceBindingSignature(item = {}) {
  return canonicalJson({
    claim_statement: item.claim_statement ?? null,
    evidence: (item.evidence_refs || []).map((ref) => ref.sha256),
  })
}

export function bindingsMatch(previousItem, currentItem) {
  if (!previousItem || !currentItem) return false
  return evidenceBindingSignature(previousItem) === evidenceBindingSignature(currentItem)
}
