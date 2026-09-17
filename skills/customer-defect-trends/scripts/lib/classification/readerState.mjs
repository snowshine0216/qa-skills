import { resolveRecordDecision } from './effectiveDecision.mjs'
import { ASSESSMENT_FIELDS, DECISION_STATES } from './schema.mjs'
import { evidenceChangedFields, publicAssessment } from './decisionContext.mjs'

const copyList = (value) => [...(value ?? [])]

const hasList = (value) => Array.isArray(value) && value.length > 0

const retainedState = (state) => state === 'conflicted' || state === 'human_accepted'

const chartExcludedState = (state) => (
  state === 'conflicted' || state === 'withdrawn' || state === 'stale'
)

function fieldView(fieldDecision) {
  if (!fieldDecision) {
    return { state: null, effectiveValue: null, currentlyVerified: false }
  }
  const view = {
    state: fieldDecision.state ?? null,
    effectiveValue: fieldDecision.effectiveValue ?? null,
    currentlyVerified: fieldDecision.currentlyVerified === true,
  }
  if (fieldDecision.conflict) view.conflict = { ...fieldDecision.conflict }
  return view
}

export function publicDecision(decision) {
  if (!decision) return null
  return Object.fromEntries(ASSESSMENT_FIELDS.map((field) => [field, fieldView(decision[field])]))
}

function listDisplay(record, draft, decision, field) {
  if (hasList(record[field])) return copyList(record[field])
  const state = decision?.[field]?.state
  const retained = decision?.[field]?.effectiveValue
  if (retainedState(state) && Array.isArray(retained)) return copyList(retained)
  if (hasList(draft?.[field])) return copyList(draft[field])
  if (hasList(retained)) return copyList(retained)
  return copyList(record[field])
}

function rcaDisplay(record, draft, decision) {
  if (record.rcaClass != null) {
    return { rcaClass: record.rcaClass, rcaGist: record.rcaGist ?? null }
  }
  const state = decision?.rca?.state
  const value = decision?.rca?.effectiveValue
  if (retainedState(state) && value != null) {
    return { rcaClass: value, rcaGist: record.rcaGist ?? null }
  }
  if (draft?.rcaClass != null) {
    return { rcaClass: draft.rcaClass, rcaGist: draft.rcaGist ?? null }
  }
  if (value != null) {
    return { rcaClass: value, rcaGist: draft?.rcaGist ?? record.rcaGist ?? null }
  }
  return { rcaClass: record.rcaClass ?? null, rcaGist: record.rcaGist ?? null }
}

export function decorateRecord({ record, assessment = null, decision = null, draft = null } = {}) {
  const rca = rcaDisplay(record, draft, decision)
  const effective = {
    deliverySurface: listDisplay(record, draft, decision, 'deliverySurface'),
    capability: listDisplay(record, draft, decision, 'capability'),
    rcaClass: rca.rcaClass,
    rcaGist: rca.rcaGist,
  }
  return {
    ...record,
    deliverySurface: effective.deliverySurface,
    capability: effective.capability,
    rcaClass: effective.rcaClass,
    rcaGist: effective.rcaGist,
    assessment: publicAssessment(assessment),
    decision: publicDecision(decision),
    draft: draft ?? null,
    effective,
  }
}

export function verifiedRecords(records, field) {
  return (records ?? []).filter((record) => record.decision?.[field]?.currentlyVerified === true)
}

export function chartRecordsFor(records, field) {
  return (records ?? []).filter((record) => (
    !chartExcludedState(record.decision?.[field]?.state)
  ))
}

function overlayStamp(acceptedAt, value) {
  if (!acceptedAt) return null
  return { value, acceptedAt }
}

export function humanOverlayFromRecord(record) {
  return {
    deliverySurface: overlayStamp(
      record?.overlay?.deliverySurfaceAcceptedAt,
      copyList(record?.deliverySurface),
    ),
    capability: overlayStamp(record?.overlay?.capabilityAcceptedAt, copyList(record?.capability)),
    rca: overlayStamp(record?.overlay?.rcaAcceptedAt, record?.rcaClass ?? null),
  }
}

export function decisionFromSidecar(record, assessment, now) {
  if (!assessment) return record?.decision ?? null
  return resolveRecordDecision({
    assessment: publicAssessment(assessment),
    humanOverlay: humanOverlayFromRecord(record),
    now,
    evidenceChangedFields: evidenceChangedFields({ assessment, record }),
  })
}

export function assessmentSummary(assessment) {
  if (!assessment) return null
  return {
    outcome: assessment.outcome ?? null,
    testingGapSubtype: assessment.proposed?.rca?.testingGapSubtype ?? null,
    sourceBundleDigest: assessment.sourceBundleDigest ?? null,
  }
}

const emptyStateCounts = (denominator) => Object.fromEntries(
  DECISION_STATES.map((state) => [state, { count: 0, denominator }]),
)

function fieldSummary(records, field) {
  const denominator = records.length
  const counts = emptyStateCounts(denominator)
  let verified = 0
  for (const record of records) {
    const state = record.decision?.[field]?.state
    if (DECISION_STATES.includes(state)) {
      counts[state] = { count: counts[state].count + 1, denominator }
    }
    if (record.decision?.[field]?.currentlyVerified === true) verified += 1
  }
  return { ...counts, currentlyVerified: { count: verified, denominator } }
}

export function summarizeDecisions(records) {
  const list = records ?? []
  return {
    population: list.length,
    ...Object.fromEntries(ASSESSMENT_FIELDS.map((field) => [field, fieldSummary(list, field)])),
  }
}
