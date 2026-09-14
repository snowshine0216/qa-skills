import { valuesEqual } from './digest.mjs'
import { ASSESSMENT_FIELDS } from './schema.mjs'

const decision = (state, effectiveValue, extra = {}) => ({
  state,
  effectiveValue,
  ...extra,
  currentlyVerified: extra.currentlyVerified === true,
})

function hasHuman(human) {
  return Boolean(human && Object.hasOwn(human, 'value') && human.acceptedAt)
}

function withdrawnAuto(autoEvent) {
  return Boolean(autoEvent?.withdrawn || autoEvent?.state === 'withdrawn')
}

function failedGateState(outcome) {
  return outcome === 'insufficient_evidence' ? 'insufficient_evidence' : 'proposed'
}

function historyFrom(autoEvent) {
  const previous = autoEvent?.previous
  if (previous) return [previous]
  return autoEvent ? [autoEvent] : []
}

export function resolveFieldDecision({
  field,
  proposed,
  human = null,
  autoEvent = null,
  authorization = null,
  evidenceChanged = false,
  gatesPass = false,
  outcome,
  now,
} = {}) {
  if (withdrawnAuto(autoEvent) && !hasHuman(human)) {
    return decision('withdrawn', autoEvent?.previous?.value ?? autoEvent?.value ?? proposed, {
      currentlyVerified: false,
      history: historyFrom(autoEvent),
      field,
      now,
    })
  }
  if (hasHuman(human)) {
    if (valuesEqual(human.value, proposed) && !evidenceChanged) {
      return decision('human_accepted', human.value, { currentlyVerified: true })
    }
    return decision('conflicted', human.value, {
      currentlyVerified: false,
      conflict: { prior: human.value, candidate: proposed, evidenceChanged: Boolean(evidenceChanged) },
    })
  }
  if (!gatesPass) {
    return decision(failedGateState(outcome), proposed, { currentlyVerified: false })
  }
  return decision('proposed', proposed, { currentlyVerified: false })
}

function proposedValue(assessment, field) {
  if (field === 'rca') return assessment?.proposed?.rca?.value ?? null
  return assessment?.proposed?.[field]?.values ?? []
}

function overlayFor(humanOverlay, field) {
  return humanOverlay?.[field] ?? null
}

export function resolveRecordDecision({
  assessment,
  humanOverlay = {},
  authorization = null,
  now,
  evidenceChanged = false,
  evidenceChangedFields = {},
  autoEvents = {},
} = {}) {
  const gatesPass = assessment?.outcome === 'classified'
  const fields = Object.fromEntries(ASSESSMENT_FIELDS.map((field) => [
    field,
    resolveFieldDecision({
      field,
      proposed: proposedValue(assessment, field),
      human: overlayFor(humanOverlay, field),
      autoEvent: autoEvents[field] ?? null,
      authorization,
      evidenceChanged: Object.hasOwn(evidenceChangedFields, field)
        ? evidenceChangedFields[field]
        : evidenceChanged,
      gatesPass,
      outcome: assessment?.outcome,
      now,
    }),
  ]))
  const currentlyVerifiedFields = ASSESSMENT_FIELDS.filter((field) => (
    fields[field].currentlyVerified === true && fields[field].state !== 'conflicted'
  ))
  return { ...fields, currentlyVerifiedFields }
}
