import { join } from 'node:path'
import { readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { digestOf } from '../delivery/digest.mjs'
import { listRecords } from '../record/persist.mjs'
import { resolveRecordsRoot } from '../refresh/resolve.mjs'
import { evidencePath, historyRoot } from '../refresh/store.mjs'
import { CURRENT_CALENDAR_POLICY } from '../series/calendarPolicy.mjs'
import { attributeChanges } from './attribute.mjs'
import { diffAxes } from './axes.mjs'
import { appendMigrationEvent, buildMigrationEvent } from './events.mjs'
import { shadowReportPath } from './paths.mjs'
import { classifyLegacyProvenance, importLegacyField } from './provenance.mjs'
import { buildShadowReport } from './report.mjs'

const completenessStatus = (lookup) => {
  if (lookup?.truncated === true) return 'truncated'
  const raw = lookup?.completeness?.status ?? lookup?.evidenceStatus ?? lookup?.status ?? 'unknown'
  return raw === 'unavailable' ? 'optional-unavailable' : raw
}

const decisionOf = (record) => {
  const overlay = record?.overlay ?? {}
  if (overlay.rcaAcceptedAt || overlay.deliverySurfaceAcceptedAt || overlay.capabilityAcceptedAt) {
    return 'human_accepted'
  }
  return 'proposed'
}

const mapByKey = async (records, readValue) => {
  const entries = await Promise.all(records.map(async (record) => [record.key, await readValue(record)]))
  return Object.fromEntries(entries)
}

export async function loadSnapshotBundle(root) {
  const { publishedRoot, current } = await resolveRecordsRoot(root)
  const records = await listRecords(publishedRoot)
  const historyRecords = await listRecords(historyRoot(publishedRoot))
  const population = await readJson(join(publishedRoot, 'population.json'), null)
  const receipt = await readJson(join(publishedRoot, 'receipts', 'search.json'), null)
  const evidence = await mapByKey(records, async (record) => {
    const lookup = await readJson(evidencePath(publishedRoot, record.key), null)
    return { status: completenessStatus(lookup), digest: lookup?.sourceBundleDigest ?? null }
  })
  const decisions = Object.fromEntries(records.map((record) => [record.key, decisionOf(record)]))
  return {
    snapshotId: current?.snapshotId ?? population?.snapshotId ?? null,
    calendarPolicy: population?.calendarPolicy ?? CURRENT_CALENDAR_POLICY,
    records,
    historyRecords,
    keys: population?.activeKeys ?? records.map((record) => record.key),
    decisions,
    evidence,
    receiptDigest: receipt?.digest ?? null,
    drafts: {},
  }
}

const importFromBundle = (bundle) => (bundle.records ?? []).map((record) => importLegacyField({
  value: record.rcaClass,
  provenance: classifyLegacyProvenance({
    acceptedAt: record.overlay?.rcaAcceptedAt,
    draft: bundle.drafts?.[record.key] ?? null,
  }),
}))

export async function runShadow({ baselineRoot, shadowRoot, reportPath } = {}) {
  const baseline = await loadSnapshotBundle(baselineRoot)
  const shadow = await loadSnapshotBundle(shadowRoot)
  const diff = diffAxes(baseline, shadow)
  const attributed = attributeChanges(diff)
  const report = buildShadowReport({
    baseline,
    shadow,
    diff,
    attributed,
    imported: importFromBundle(baseline),
  })
  const path = reportPath ?? shadowReportPath(shadowRoot)
  await writeJsonAtomic(path, report)
  await appendMigrationEvent(shadowRoot, buildMigrationEvent({
    action: 'shadow',
    fromSnapshotId: baseline.snapshotId,
    toSnapshotId: shadow.snapshotId,
    reportDigest: digestOf(report),
  }))
  return { reportPath: path, report }
}
