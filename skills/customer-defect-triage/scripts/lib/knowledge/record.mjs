import { deepFreeze, hasExactKeys } from '../observation/schema.mjs'
import { assertEvidenceIds } from './excerpts.mjs'
import { assertClosedInput, isClosureRevision, isIssueKey, isPositiveGeneration, isTimestamp } from './identity.mjs'
import { buildLessons, buildProvenance } from './lessons.mjs'
import { evaluateKnowledgeReadiness } from './readiness.mjs'

const RECORD_KEYS = Object.freeze([
  'schemaVersion', 'issueKey', 'lifecycleGeneration', 'closureRevision', 'closedAt',
  'jira', 'triage', 'lessons', 'provenance', 'knowledgeReadiness', 'supersededByReopen',
])
const JIRA_KEYS = Object.freeze(['status', 'resolution', 'primaryOwnerAccountId'])
const TRIAGE_KEYS = Object.freeze(['reproductionState', 'informationState'])
const LESSON_KEYS = Object.freeze(['rootCause', 'workaround', 'fix', 'acceptedOwnershipFacts'])

const jiraOf = (snapshot) => ({
  status: snapshot.status,
  resolution: snapshot.resolution,
  primaryOwnerAccountId: snapshot.primaryOwner.accountId,
})

const assembleRecord = ({ snapshot, observations, ownerFeedback }) => {
  const record = {
    schemaVersion: 1,
    issueKey: snapshot.issueKey,
    lifecycleGeneration: snapshot.lifecycleGeneration,
    closureRevision: snapshot.closureRevision,
    closedAt: snapshot.closedAt,
    jira: jiraOf(snapshot),
    triage: { ...snapshot.triage },
    lessons: buildLessons({ observations, ownerFeedback }),
    provenance: buildProvenance(observations),
    supersededByReopen: null,
  }
  return { ...record, knowledgeReadiness: evaluateKnowledgeReadiness(record) }
}

export const buildClosedDefectRecord = (input) => {
  const snapshot = input?.snapshot
  const observations = Array.isArray(input?.observations) ? input.observations : []
  const ownerFeedback = input?.ownerFeedback ?? { accepted: [] }
  assertClosedInput({ snapshot, observations, ownerFeedback })
  assertEvidenceIds(observations)
  return deepFreeze(assembleRecord({ snapshot, observations, ownerFeedback }))
}

const lessonErrors = (lessons) => {
  if (!hasExactKeys(lessons, LESSON_KEYS)) return ['SCHEMA_INVALID']
  return LESSON_KEYS.flatMap((key) => Array.isArray(lessons[key]) ? [] : ['SCHEMA_INVALID'])
}

const recordErrors = (record) => {
  if (!hasExactKeys(record, RECORD_KEYS) || record.schemaVersion !== 1) return ['SCHEMA_INVALID']
  if (!isIssueKey(record.issueKey) || !isPositiveGeneration(record.lifecycleGeneration)) return ['ISSUE_KEY_MISMATCH']
  if (!isClosureRevision(record.closureRevision)) return ['MISSING_CLOSURE_REVISION']
  if (!isTimestamp(record.closedAt)) return ['NON_CLOSED_SNAPSHOT']
  if (!hasExactKeys(record.jira, JIRA_KEYS) || !hasExactKeys(record.triage, TRIAGE_KEYS)) return ['SCHEMA_INVALID']
  return lessonErrors(record.lessons)
}

export const validateClosedDefectRecord = (record) => {
  const errors = recordErrors(record)
  if (errors.length) return { ok: false, errors }
  const readiness = evaluateKnowledgeReadiness(record)
  return readiness.status === 'rejected'
    ? { ok: false, errors: readiness.reasons }
    : { ok: true, errors: [] }
}
