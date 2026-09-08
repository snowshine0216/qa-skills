import { join } from 'node:path'
import { writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { partitionFamilies } from '../analytics/families.mjs'
import { summarizeOverlap } from '../analytics/ratios.mjs'
import { summarizeMetrics, summarizeOverlapForExport } from '../analytics/summarize.mjs'
import { summarizeBatch } from '../investigation/batch.mjs'
import { readAnalyticsSnapshot } from '../analytics/write.mjs'
import { decorateRecordsFromSidecars } from '../classification/loadSidecars.mjs'
import { summarizeLeadTimes } from '../clock/leadTime.mjs'
import { listRecords } from '../record/persist.mjs'
import { resolveRecordsRoot } from '../refresh/resolve.mjs'

export const TEST_PLANNING_SCHEMA_VERSION = 'customer-defect-trends-test-planning/v1'

const FORBIDDEN = Object.freeze([
  { re: /INC\d+/, label: 'INC' },
  { re: /\bSN\d+/, label: 'SN' },
  { re: /customfield_10355/, label: 'customfield_10355' },
  { re: /hasServiceNowCase/, label: 'hasServiceNowCase' },
  { re: /Acme Fixture Co/, label: 'Acme Fixture Co' },
])

const exportField = (field) => ({
  state: field?.state ?? null,
  effectiveValue: field?.effectiveValue ?? null,
})

const toDecisionExport = (decision) => ({
  deliverySurface: exportField(decision?.deliverySurface),
  capability: exportField(decision?.capability),
  rca: exportField(decision?.rca),
})

const toExportRecord = (record) => ({
  key: record.key,
  project: record.project,
  defectRelease: record.defectRelease,
  escalated: record.escalated,
  regression: record.regression,
  issueCategory: record.issueCategory,
  deliverySurface: [...(record.deliverySurface ?? [])],
  capability: [...(record.capability ?? [])],
  rcaClass: record.rcaClass,
  rcaGist: record.rcaGist ?? null,
  created: record.created,
  firstToDoneAt: record.firstToDoneAt,
  statusCategory: record.statusCategory,
  decision: toDecisionExport(record.decision),
})

export function assertExportClean(payload) {
  const text = JSON.stringify(payload)
  for (const { re, label } of FORBIDDEN) {
    if (re.test(text)) throw new Error(`test-planning export must not contain ${label}`)
  }
  return payload
}

const overlapFrom = (analytics) => {
  if (analytics?.overlap) return summarizeOverlapForExport(analytics.overlap)
  if (Array.isArray(analytics?.families)) {
    return summarizeOverlapForExport(summarizeOverlap(partitionFamilies(analytics.families)))
  }
  return summarizeOverlapForExport(null)
}

const preventionTrial = (prevention) => {
  const trials = prevention.trials ?? prevention.trial ?? {}
  const backlogIds = trials.backlogIds
    ?? (trials.backlog ?? []).map((row) => row?.actionId ?? row)
  return {
    activeId: trials.activeId ?? trials.active?.actionId ?? null,
    backlogIds: (backlogIds ?? []).filter(Boolean),
  }
}

const preventionAction = (action) => ({
  actionId: action.actionId,
  actionType: action.actionType,
  state: action.state,
  verificationStatus: action.verification?.status ?? action.verificationStatus ?? null,
  adoptionStatus: action.adoption?.status ?? action.adoptionStatus ?? null,
  outcomeStatus: action.outcomes?.status ?? action.outcomeStatus ?? null,
  effectiveness: action.effectiveness?.label ?? action.effectiveness ?? null,
})

const batchCount = (part) => {
  if (part == null) return 0
  if (Number.isFinite(part.value)) return part.value
  if (Number.isFinite(part)) return part
  return 0
}

const investigationFindings = (findings) => {
  const rows = Array.isArray(findings) ? findings : Object.values(findings ?? {})
  return rows
    .filter((row) => row != null && typeof row === 'object')
    .map((row) => ({
      familyId: row.familyId ?? null,
      claimKind: row.claimKind ?? 'association',
      proofStatus: row.proofStatus ?? null,
    }))
}

function investigationPayload(investigation) {
  if (investigation == null) return null
  const batchInput = investigation.batch ?? investigation
  const findings = investigationFindings(investigation.findings)
  const hasRows = Array.isArray(batchInput?.cases) || Array.isArray(batchInput?.selected)
  const hasSummary = batchInput?.selected != null || batchInput?.completed != null
  if (!hasRows && !hasSummary && findings.length === 0) return null
  const batch = hasRows ? summarizeBatch(batchInput) : batchInput
  return {
    batch: {
      selected: batchCount(batch.selected),
      completed: batchCount(batch.completed),
      proven: batchCount(batch.proven),
      contradicted: batchCount(batch.contradicted),
      inconclusive: batchCount(batch.inconclusive),
      blocked: batchCount(batch.blocked),
    },
    findings,
  }
}

function preventionPayload(prevention) {
  if (prevention == null) return null
  const actions = Array.isArray(prevention.actions) ? prevention.actions : []
  const metrics = Array.isArray(prevention.metrics) ? prevention.metrics : []
  const dossiers = Array.isArray(prevention.dossiers) ? prevention.dossiers : []
  const trial = preventionTrial(prevention)
  const evaluations = prevention.evaluations ?? prevention.evaluation
  if (
    actions.length === 0
    && metrics.length === 0
    && dossiers.length === 0
    && trial.activeId == null
    && trial.backlogIds.length === 0
    && !evaluations
  ) {
    return null
  }
  return {
    actions: actions.map(preventionAction),
    trial,
    metrics: summarizeMetrics(metrics),
  }
}

export function exportTestPlanning(records, pointer = {}, analytics = {}) {
  const payload = {
    schemaVersion: TEST_PLANNING_SCHEMA_VERSION,
    snapshotId: pointer.snapshotId ?? null,
    reviewRevision: Number.isFinite(pointer.reviewRevision) ? pointer.reviewRevision : 0,
    leadTimeSummary: summarizeLeadTimes(records),
    records: (records ?? []).map(toExportRecord),
    analytics: {
      metrics: Array.isArray(analytics.metrics) ? analytics.metrics : [],
      overlap: overlapFrom(analytics),
    },
  }
  const prevention = preventionPayload(analytics.prevention)
  const investigation = investigationPayload(analytics.investigation)
  return {
    ...payload,
    ...(prevention == null ? {} : { prevention }),
    ...(investigation == null ? {} : { investigation }),
  }
}

export function testPlanningPath(outputRoot) {
  return join(outputRoot, 'exports', 'test-planning.json')
}

export async function writeTestPlanningExport(outputRoot) {
  const { publishedRoot, current } = await resolveRecordsRoot(outputRoot)
  const records = await decorateRecordsFromSidecars(await listRecords(publishedRoot), publishedRoot)
  const bundle = await readAnalyticsSnapshot(publishedRoot)
  const payload = assertExportClean(exportTestPlanning(records, {
    snapshotId: current?.snapshotId ?? bundle.metrics?.[0]?.snapshotId ?? null,
    reviewRevision: current?.reviewRevision ?? 0,
  }, {
    metrics: summarizeMetrics(bundle.metrics ?? []),
    families: bundle.families,
    overlap: bundle.overlap,
    prevention: bundle.prevention,
    investigation: bundle.investigation,
  }))
  const path = testPlanningPath(publishedRoot)
  await writeJsonAtomic(path, payload)
  return path
}
