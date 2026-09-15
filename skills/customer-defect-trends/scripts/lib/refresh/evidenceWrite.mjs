import { readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { buildComplaintContext } from '../evidence/complaint.mjs'
import { lookupHistoricalEvidence } from '../evidence/lookup.mjs'
import { DEFAULT_LIMITS, SCHEMA_VERSION } from '../evidence/schema.mjs'
import { buildSearchRecord } from '../evidence/search.mjs'
import { evidencePath } from './store.mjs'

export function unknownLookup({ key, cutoffAt } = {}) {
  return {
    schemaVersion: SCHEMA_VERSION,
    complaintKey: key,
    cutoffAt,
    search: buildSearchRecord({
      scope: 'exact-key',
      complete: false,
      limits: DEFAULT_LIMITS,
      nextLookup: null,
    }),
    sources: [],
    planned: { status: 'unknown', scenarios: [] },
    executed: { status: 'unknown', attempts: [] },
    applicability: {
      status: 'unknown',
      reason: 'missing-feature-id',
      selectedIdentity: null,
    },
    evidenceStatus: 'unknown',
    unknown: { reason: 'missing-feature-id', nextAction: 'supply-feature-id' },
  }
}

function commentsView(acquired, key) {
  if (acquired == null) return { items: [], complete: false, truncated: false, pageCount: null }
  if (Array.isArray(acquired)) {
    return { items: acquired, complete: false, truncated: false, pageCount: null }
  }
  if (Array.isArray(acquired.items)) {
    return {
      items: acquired.items,
      complete: acquired.complete === true,
      truncated: acquired.truncated === true,
      pageCount: acquired.pageCount ?? null,
    }
  }
  const items = acquired.comments?.[key]
  const receipt = (acquired.receipts ?? []).find((row) => row?.key === key) ?? null
  return {
    items: Array.isArray(items) ? items : [],
    complete: receipt?.complete === true && receipt?.truncated !== true,
    truncated: receipt?.truncated === true,
    pageCount: receipt?.pageCount ?? null,
  }
}

export async function lookupForRecord({
  key,
  issue = null,
  cutoffAt,
  snapshotId,
  lookupEvidence,
  evidenceDeps,
  comments,
  lineage,
  decisions,
  sourceRefs,
  record,
  budget,
} = {}) {
  if (lookupEvidence) {
    return lookupEvidence({
      key, issue, cutoffAt, snapshotId, comments, lineage, decisions, sourceRefs, record,
    })
  }
  if (evidenceDeps) {
    return lookupHistoricalEvidence({
      complaint: buildComplaintContext({
        record: record ?? { key }, issue, comments, lineage, decisions, sourceRefs: sourceRefs ?? {},
      }),
      cutoffAt,
      deps: evidenceDeps,
      budget,
    })
  }
  return unknownLookup({ key, cutoffAt })
}

export async function writeEvidenceSidecars({
  staging,
  records,
  issues = [],
  cutoffAt,
  snapshotId,
  lookupEvidence,
  evidenceDeps,
  comments,
  lineageRows = [],
  decisions = {},
  sourceRefsByKey = {},
  budget,
} = {}) {
  const byKey = new Map(issues.map((issue) => [issue.key, issue]))
  const lineageByKey = new Map((lineageRows ?? []).map((row) => [row.key, row]))
  const lookups = {}
  for (const row of records) {
    const lookup = await lookupForRecord({
      key: row.key,
      issue: byKey.get(row.key) ?? null,
      cutoffAt,
      snapshotId,
      lookupEvidence,
      evidenceDeps,
      comments: commentsView(comments, row.key),
      lineage: lineageByKey.get(row.key) ?? null,
      decisions: decisions[row.key] ?? decisions,
      sourceRefs: sourceRefsByKey[row.key] ?? {},
      record: row,
      budget,
    })
    await writeJsonAtomic(evidencePath(staging, row.key), lookup)
    lookups[row.key] = lookup
  }
  return lookups
}

export async function loadEvidenceSidecars(staging, keys) {
  const lookups = {}
  for (const key of keys) {
    const lookup = await readJson(evidencePath(staging, key), null)
    if (lookup == null) throw new Error(`missing evidence sidecar: ${key}`)
    lookups[key] = lookup
  }
  return lookups
}
