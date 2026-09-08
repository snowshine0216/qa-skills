import { readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { assessRecord } from '../classification/assess.mjs'
import { validateAssessmentBatch } from '../classification/batch.mjs'
import { sourceBundleDigest } from '../classification/digest.mjs'
import { resolveRecordDecision } from '../classification/effectiveDecision.mjs'
import { assessmentPath } from './store.mjs'

export const DEFAULT_ASSESSMENT_VERSIONS = Object.freeze({
  classifierVersion: 'customer-defect-trends-classifier/v1',
  promptVersion: 'none',
  rubricVersion: 'customer-defect-trends-rubric/v1',
  policyVersion: 'customer-defect-trends-policy/v1',
})

const acceptedField = (record, field, value) => {
  const acceptedAt = record?.overlay?.[`${field}AcceptedAt`]
  return acceptedAt ? { [field]: { value, acceptedAt } } : {}
}

export function humanOverlayFromRecord(record) {
  return {
    ...acceptedField(record, 'deliverySurface', record?.deliverySurface),
    ...acceptedField(record, 'capability', record?.capability),
    ...acceptedField(record, 'rca', record?.rcaClass),
  }
}

export function digestByKeyFromLookups(lookups = {}) {
  return Object.fromEntries(
    Object.entries(lookups).map(([key, lookup]) => [key, sourceBundleDigest(lookup)]),
  )
}

async function loadPreviousAssessment(previousRoot, key) {
  if (!previousRoot) return null
  return readJson(assessmentPath(previousRoot, key), null)
}

async function defaultAssessRecords({ records, lookups, snapshotId, previousRoot, versions }) {
  const assessments = []
  for (const record of records) {
    assessments.push(assessRecord({
      key: record.key,
      snapshotId,
      lookup: lookups[record.key],
      proposal: {},
      versions,
      previousAssessment: await loadPreviousAssessment(previousRoot, record.key),
    }))
  }
  return assessments
}

export async function collectAssessments({
  records, lookups, snapshotId, previousRoot, options,
} = {}) {
  if (Object.hasOwn(options ?? {}, 'assessments')) return options.assessments
  if (options?.assessRecords) {
    return options.assessRecords({ records, lookups, snapshotId, previousRoot })
  }
  return defaultAssessRecords({
    records,
    lookups,
    snapshotId,
    previousRoot,
    versions: options?.versions ?? DEFAULT_ASSESSMENT_VERSIONS,
  })
}

export async function writeAssessments(staging, assessments) {
  for (const assessment of assessments) {
    await writeJsonAtomic(assessmentPath(staging, assessment.key), assessment)
  }
}

function digestChanged(previous, assessment) {
  return Boolean(previous && previous.sourceBundleDigest !== assessment.sourceBundleDigest)
}

export async function resolveDecisions({ records, assessments, previousRoot, now } = {}) {
  const byKey = Object.fromEntries((assessments ?? []).map((row) => [row.key, row]))
  const decisions = {}
  for (const record of records) {
    const assessment = byKey[record.key]
    const previous = await loadPreviousAssessment(previousRoot, record.key)
    decisions[record.key] = resolveRecordDecision({
      assessment,
      humanOverlay: humanOverlayFromRecord(record),
      authorization: null,
      now,
      evidenceChanged: digestChanged(previous, assessment),
    })
  }
  return decisions
}

export async function integrateAssessments({
  staging, records, lookups, snapshotId, previousRoot, options, at,
} = {}) {
  const assessments = await collectAssessments({
    records, lookups, snapshotId, previousRoot, options,
  })
  validateAssessmentBatch({
    activeKeys: records.map((record) => record.key),
    snapshotId,
    digestByKey: digestByKeyFromLookups(lookups),
    assessments,
  })
  await writeAssessments(staging, assessments)
  const decisions = await resolveDecisions({ records, assessments, previousRoot, now: at })
  await options.writeProjection(staging)
  await options.writeExport(staging)
  return { assessments, decisions }
}
