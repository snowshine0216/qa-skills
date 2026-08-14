import { deepFreeze } from '../observation/schema.mjs'
import { redactText } from '../redact-sensitive.mjs'
import { isEvidenceId } from './excerpts.mjs'

const CONTENT_KEYS = Object.freeze(['rootCause', 'workaround', 'fix'])
const LESSON_KEYS = Object.freeze([...CONTENT_KEYS, 'acceptedOwnershipFacts'])
const CHANGELOG_SOURCES = new Set(['jira_changelog', 'jira_resolution', 'resolution', 'changelog'])

const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)

const isValidShape = (record) => isObject(record)
  && isObject(record.lessons)
  && LESSON_KEYS.every((key) => Array.isArray(record.lessons[key]))
  && Array.isArray(record.provenance)
  && isObject(record.triage)

const contentLessons = (record) => CONTENT_KEYS.flatMap((key) => record.lessons[key])

const matchedProvenance = (item, provenance) =>
  provenance.filter((entry) => entry.evidenceId === item.evidenceId)

const withSupport = (items, provenance) => items.map((item) => ({
  item,
  matched: matchedProvenance(item, provenance),
}))

const supportedItems = (items, provenance) =>
  withSupport(items, provenance).filter(({ matched }) => matched.length > 0)

const authorsOf = ({ item, matched }) => [item.authorKind, ...matched.map((entry) => entry.authorKind)]
const sourcesOf = ({ item, matched }) => [item.sourceKind, ...matched.map((entry) => entry.sourceKind)].filter(Boolean)

const hasHuman = (support) => authorsOf(support).includes('human')
const hasChangelog = (support) => sourcesOf(support).some((kind) => CHANGELOG_SOURCES.has(kind))
const hasFixReference = ({ item }) => typeof item.fixReference === 'string' && item.fixReference.length > 0
const sourceKindSet = (supports) => new Set(supports.flatMap(sourcesOf))

const hasEnvironmentValue = (value) => typeof value === 'string' && value.trim().length > 0

const recordEnvironments = (record) => [
  ...contentLessons(record).map((item) => item.environment),
  ...record.provenance.map((entry) => entry.environment),
]

const hasEnvironment = (record) => recordEnvironments(record).some(hasEnvironmentValue)

const qualifiesRootCause = (record) => {
  const supports = supportedItems(record.lessons.rootCause, record.provenance)
  if (supports.length === 0) return false
  return supports.some((support) => hasHuman(support) || hasChangelog(support))
    || sourceKindSet(supports).size >= 2
}

const qualifiesWorkaroundOrFix = (record) => {
  const supports = supportedItems([...record.lessons.workaround, ...record.lessons.fix], record.provenance)
  return supports.some((support) => hasHuman(support) || hasFixReference(support))
}

const qualifiesReproduction = (record) =>
  record.triage.reproductionState === 'confirmed' && hasEnvironment(record)

const qualifiesOwnership = (record) =>
  record.lessons.acceptedOwnershipFacts.some((fact) => isEvidenceId(fact.evidenceId))

const hasQualifyingLesson = (record) => qualifiesRootCause(record)
  || qualifiesWorkaroundOrFix(record)
  || qualifiesReproduction(record)
  || qualifiesOwnership(record)

const excerptsOf = (record) => contentLessons(record)
  .map((item) => item?.excerpt)
  .filter((value) => typeof value === 'string')

const evidenceHolders = (record) => [
  ...contentLessons(record),
  ...record.lessons.acceptedOwnershipFacts,
  ...record.provenance,
]

const rejectedReasons = (record) => {
  if (!isValidShape(record)) return ['schema-invalid']
  return [
    ...(excerptsOf(record).some((excerpt) => redactText(excerpt).findings.length > 0) ? ['secret-scan-failed'] : []),
    ...(evidenceHolders(record).some((item) => !isEvidenceId(item?.evidenceId)) ? ['invalid-evidence-ref'] : []),
  ]
}

const isAutomationOnly = (record) => {
  const supports = supportedItems(contentLessons(record), record.provenance)
  if (supports.length === 0) return false
  return supports.every((support) => authorsOf(support).every((kind) => kind === 'automation' || kind == null))
}

const missingSpecificReasons = (record) => [
  ...(contentLessons(record).some((item) => matchedProvenance(item, record.provenance).length === 0)
    ? ['missing-evidence-provenance'] : []),
  ...(isAutomationOnly(record) ? ['automation-only-unverified'] : []),
  ...(record.triage.reproductionState === 'confirmed' && !hasEnvironment(record)
    ? ['missing-environment-context'] : []),
]

const incompleteReasons = (record) => {
  if (record.triage.reproductionState === 'conflicting') return ['unresolved-contradiction']
  if (hasQualifyingLesson(record)) return []
  const reasons = missingSpecificReasons(record)
  return reasons.length ? reasons : ['missing-reusable-lesson']
}

export const evaluateKnowledgeReadiness = (record) => {
  const rejected = rejectedReasons(record)
  if (rejected.length) return deepFreeze({ status: 'rejected', reasons: rejected })
  const reasons = incompleteReasons(record)
  if (reasons.length) return deepFreeze({ status: 'incomplete', reasons })
  return deepFreeze({ status: 'ready', reasons: [] })
}
