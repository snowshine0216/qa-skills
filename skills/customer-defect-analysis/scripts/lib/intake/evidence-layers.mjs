import { isSubstantiveEvidenceValue } from '../causation/evidence-values.mjs'
import { isTicketLocator } from './complaint-contract.mjs'
import { borrowedFrom } from './reconstruction-fingerprint.mjs'
import { extractNamedIssueKeys } from './related-tickets.mjs'

export const LAYER_NAMES = Object.freeze([
  'originalComplaint', 'attachments', 'reconstruction', 'relatedTickets',
])

const PROVENANCE = Object.freeze(['original', 'borrowed', 'unknown'])
const TOP_LEVEL_KEYS = Object.freeze(['schemaVersion', 'layers', 'conflicts'])
const RECONSTRUCTION_KEYS = Object.freeze([
  'summary', 'provenance', 'borrowedFrom', 'vizType', 'slots', 'customerSymptom', 'evidence',
])

export function deriveConflicts({ contract, reconstruction }) {
  return [
    ...kindedConflict('customerSymptom', contract?.customerSymptom?.kind, reconstruction?.customerSymptom?.kind, 'customer symptom'),
    ...(contract?.schemaVersion === 2 ? [
      ...kindedConflict('surface', contract?.surface?.kind, reconstruction?.surface?.kind, 'surface'),
      ...kindedConflict('objectKind', contract?.objectKind?.kind, reconstruction?.objectKind?.kind, 'object kind'),
    ] : []),
    ...vizTypeConflict(contract, reconstruction),
    ...slotConflict(contract, reconstruction),
  ].sort((left, right) => left.dimension.localeCompare(right.dimension))
}

export function validateEvidenceLayers({
  layers, contract, relatedSnapshots, reconstructionText, currentKey, snapshot,
} = {}) {
  if (!isRecord(layers) || !hasOnlyKeys(layers, TOP_LEVEL_KEYS) || layers.schemaVersion !== 1) {
    return { valid: false, errors: ['evidence layers must be schemaVersion 1 with layers and conflicts'] }
  }
  const errors = [
    ...namedLayerErrors(layers.layers, contract),
    ...reconstructionShapeErrors(layers.layers?.reconstruction, contract),
    ...provenanceErrors({ reconstruction: layers.layers?.reconstruction, reconstructionText, relatedSnapshots }),
    ...conflictErrors({ layers, contract }),
    ...relatedKeyErrors({ layers: layers.layers, relatedSnapshots, snapshot, currentKey }),
  ]
  return { valid: errors.length === 0, errors }
}

function kindedConflict(dimension, left, right, label) {
  if (left === right) return []
  return [conflict(dimension, left, right, `${label} ${left} disagrees with reconstruction ${right}`)]
}

function vizTypeConflict(contract, reconstruction) {
  const left = contract?.vizType?.statement
  const right = reconstruction?.vizType?.statement
  if (!isSubstantiveEvidenceValue(left) || !isSubstantiveEvidenceValue(right)) return []
  if (left.trim().toLowerCase() === right.trim().toLowerCase()) return []
  return [conflict('vizType', left, right, `visualization type ${left} disagrees with reconstruction ${right}`)]
}

function slotConflict(contract, reconstruction) {
  const left = slotProjection(contract?.slots)
  const right = slotProjection(reconstruction?.slots)
  const trendConflict = left.trend.length > 0 && right.trend.length === 0
  if (!trendConflict && stable(normalizeSlots(left)) === stable(normalizeSlots(right))) return []
  return [conflict('slots', left, right, 'complaint slots disagree with reconstruction slots')]
}

function namedLayerErrors(layerMap, contract) {
  if (!isRecord(layerMap) || !hasOnlyKeys(layerMap, LAYER_NAMES)) {
    return ['layers must contain originalComplaint, attachments, reconstruction, and relatedTickets']
  }
  const allowEmptyAttachments = !contractLocators(contract).some((locator) => locator.startsWith('ticket/attachments/'))
  return [
    ...summaryEvidenceErrors('originalComplaint', layerMap.originalComplaint, false),
    ...summaryEvidenceErrors('attachments', layerMap.attachments, allowEmptyAttachments),
    ...summaryEvidenceErrors('reconstruction', layerMap.reconstruction, false),
    ...relatedEvidenceShapeErrors(layerMap.relatedTickets),
  ]
}

function reconstructionKeys(contract) {
  return contract?.schemaVersion === 2
    ? [...RECONSTRUCTION_KEYS.slice(0, 6), 'surface', 'objectKind', 'evidence']
    : RECONSTRUCTION_KEYS
}
function reconstructionShapeErrors(reconstruction, contract) {
  if (!isRecord(reconstruction) || !hasOnlyKeys(reconstruction, reconstructionKeys(contract))) {
    return ['reconstruction must include provenance, borrowedFrom, vizType, slots, and customerSymptom']
  }
  const slots = reconstruction.slots
  const validSlots = isRecord(slots) && hasOnlyKeys(slots, ['metrics', 'breakBy', 'trend'])
    && ['metrics', 'breakBy', 'trend'].every((field) => Array.isArray(slots[field]))
  const kindFields = contract?.schemaVersion === 2 ? ['customerSymptom', 'surface', 'objectKind'] : ['customerSymptom']
  return [
    ...(shaped(reconstruction.vizType, 'statement') ? [] : ['reconstruction.vizType must have a statement']),
    ...(validSlots ? [] : ['reconstruction.slots must have metrics, breakBy, and trend arrays']),
    ...kindFields.flatMap((field) => (
      shaped(reconstruction[field], 'kind') ? [] : [`reconstruction.${field} must have a kind`]
    )),
  ]
}

function shaped(value, key) {
  return isRecord(value) && hasOnlyKeys(value, [key])
}

function provenanceErrors({ reconstruction, reconstructionText, relatedSnapshots }) {
  const provenance = reconstruction?.provenance
  const source = reconstruction?.borrowedFrom ?? null
  if (!PROVENANCE.includes(provenance)) return ['reconstruction.provenance must be original, borrowed, or unknown']
  if (source !== null && !/^[A-Z][A-Z0-9]+-\d+$/.test(source)) {
    return ['reconstruction.borrowedFrom must be null or an issue key']
  }
  const hit = borrowedFrom({ reconstructionText, relatedSnapshots })
  if (!hit || (provenance === 'borrowed' && source === hit)) return []
  return [`reconstruction provenance ${provenance} is invalid because the reconstruction is borrowed from ${hit}`]
}

function conflictErrors({ layers, contract }) {
  if (!Array.isArray(layers.conflicts)) return ['conflicts must be an array']
  const expected = deriveConflicts({ contract, reconstruction: layers.layers?.reconstruction })
  return stable(layers.conflicts) === stable(expected)
    ? []
    : ['conflicts must exactly match the recomputed reconstruction disagreements']
}

function relatedKeyErrors({ layers, relatedSnapshots, snapshot, currentKey }) {
  const recorded = layers?.relatedTickets?.keys
  if (!Array.isArray(recorded)) return ['relatedTickets.keys must be an array']
  const expected = snapshot !== undefined
    ? extractNamedIssueKeys(snapshot, { currentKey })
    : Object.keys(relatedSnapshots ?? {}).sort()
  if (stable(recorded) !== stable(expected)) return [`relatedTickets.keys must be ${JSON.stringify(expected)}`]
  return relatedLocatorErrors(layers.relatedTickets.evidence, expected)
}

function relatedLocatorErrors(evidence, keys) {
  const locators = Array.isArray(evidence) ? evidence : []
  return keys.flatMap((key) => (
    locators.includes(`ticket/related/${key}.json`)
      ? []
      : [`relatedTickets evidence must include ticket/related/${key}.json`]
  ))
}

function relatedEvidenceShapeErrors(layer) {
  if (!isRecord(layer) || !hasOnlyKeys(layer, ['keys', 'evidence'])) {
    return ['relatedTickets must have keys and evidence']
  }
  return validLayerEvidence(layer.evidence, true) ? [] : ['relatedTickets evidence must be ticket/ locators']
}

function summaryEvidenceErrors(name, layer, allowEmptyEvidence) {
  if (!isRecord(layer)) return [`${name} layer is required`]
  return [
    ...(isSubstantiveEvidenceValue(layer.summary) ? [] : [`${name} summary must be a substantive statement`]),
    ...(validLayerEvidence(layer.evidence, allowEmptyEvidence) ? [] : [`${name} evidence must be ticket/ locators`]),
  ]
}

function validLayerEvidence(evidence, allowEmpty) {
  if (!Array.isArray(evidence)) return false
  if (evidence.length === 0) return allowEmpty === true
  return evidence.every(isTicketLocator)
}

function contractLocators(contract) {
  return ['vizType', 'slots', 'filtersAndParameters', 'target', 'customerSymptom', 'surface', 'objectKind']
    .flatMap((field) => contract?.[field]?.evidence ?? [])
}

function slotProjection(slots) {
  return Object.fromEntries(['metrics', 'breakBy', 'trend'].map((field) => [field, arrayOfStrings(slots?.[field])]))
}

function normalizeSlots(slots) {
  return Object.fromEntries(Object.entries(slots).map(([field, values]) => (
    [field, values.map((value) => value.trim().toLowerCase())]
  )))
}

function arrayOfStrings(value) {
  return Array.isArray(value) ? value.filter((entry) => typeof entry === 'string') : []
}

function conflict(dimension, left, right, statement) {
  return { dimension, left, right, statement }
}

function isRecord(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function hasOnlyKeys(value, keys) {
  const actual = Object.keys(value)
  return actual.length === keys.length && actual.every((key) => keys.includes(key))
}

function stable(value) {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`
  if (!value || typeof value !== 'object') return JSON.stringify(value)
  return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stable(value[key])}`).join(',')}}`
}
