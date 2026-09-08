import { readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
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
      complete: true,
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

function complaintFromIssue(key, issue) {
  return {
    key: issue?.key ?? key,
    featureKey: issue?.fields?.featureKey ?? issue?.featureKey,
  }
}

export async function lookupForRecord({
  key,
  issue = null,
  cutoffAt,
  snapshotId,
  lookupEvidence,
  evidenceDeps,
} = {}) {
  if (lookupEvidence) return lookupEvidence({ key, issue, cutoffAt, snapshotId })
  if (evidenceDeps) {
    return lookupHistoricalEvidence({
      complaint: complaintFromIssue(key, issue),
      cutoffAt,
      deps: evidenceDeps,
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
} = {}) {
  const byKey = new Map(issues.map((issue) => [issue.key, issue]))
  const lookups = {}
  for (const record of records) {
    const lookup = await lookupForRecord({
      key: record.key,
      issue: byKey.get(record.key) ?? null,
      cutoffAt,
      snapshotId,
      lookupEvidence,
      evidenceDeps,
    })
    await writeJsonAtomic(evidencePath(staging, record.key), lookup)
    lookups[record.key] = lookup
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
