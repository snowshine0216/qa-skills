import { readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { assessRecord } from '../classification/assess.mjs'
import { validateAssessmentBatch } from '../classification/batch.mjs'
import { sourceBundleDigest } from '../classification/digest.mjs'
import { resolveRecordDecision } from '../classification/effectiveDecision.mjs'
import {
  createPersistedAssessment,
  evidenceChangedFields,
  publicAssessment,
} from '../classification/decisionContext.mjs'
import { assessmentPath } from './store.mjs'
import { historyRoot } from './store.mjs'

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
  return await readJson(assessmentPath(previousRoot, key), null)
    ?? readJson(assessmentPath(historyRoot(previousRoot), key), null)
}

async function defaultAssessRecords({ records, lookups, snapshotId, previousRoot, versions }) {
  return Promise.all(records.map(async (record) => assessRecord({
    key: record.key,
    snapshotId,
    lookup: lookups[record.key],
    proposal: {},
    versions,
    previousAssessment: await loadPreviousAssessment(previousRoot, record.key),
  })))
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

export async function resolveDecisions({ records, assessments, now } = {}) {
  const byKey = Object.fromEntries((assessments ?? []).map((row) => [row.key, row]))
  return Object.fromEntries((records ?? []).map((record) => [record.key, resolveRecordDecision({
    assessment: publicAssessment(byKey[record.key]),
    humanOverlay: humanOverlayFromRecord(record),
    authorization: null,
    now,
    evidenceChangedFields: evidenceChangedFields({ assessment: byKey[record.key], record }),
  })]))
}

async function promoteAssessments({ records, assessments, previousRoot, at }) {
  const byKey = Object.fromEntries(assessments.map((row) => [row.key, row]))
  return Promise.all(records.map(async (record) => createPersistedAssessment({
    assessment: byKey[record.key],
    previousAssessment: await loadPreviousAssessment(previousRoot, record.key),
    record,
    at,
  })))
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
  const persisted = await promoteAssessments({ records, assessments, previousRoot, at })
  await writeAssessments(staging, persisted)
  const decisions = await resolveDecisions({ records, assessments: persisted, now: at })
  await options.writeProjection(staging)
  await options.writeExport(staging)
  return { assessments, decisions }
}
