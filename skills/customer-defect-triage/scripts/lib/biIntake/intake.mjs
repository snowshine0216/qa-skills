import { join } from 'node:path'
import policy from '../../../config/bi-intake.json' with { type: 'json' }
import sourceDefaults from '../../../config/jira-source.json' with { type: 'json' }
import { discoverBi } from './discovery.mjs'
import { admitsBiIssue, BI_QUARANTINE_CODE, biRecord, clearlyNotBiIssue } from './record.mjs'
import { requireBiCapture } from './capture.mjs'
import { requestedKeyOf } from '../jiraSource/hydrate.mjs'
import { applyBiOwnership } from './ownership.mjs'
import { persistBiSnapshot, readBiSnapshot } from './store.mjs'

export async function ingestBi({ outputDir, runId, now, jiraConfig, jiraReads,
  rosterPolicy, sourceConfig = sourceDefaults, biIO }) {
  const root = join(outputDir, 'bi-intake')
  const previous = await readBiSnapshot(root)
  const fetched = await discoverBi({
    jiraConfig, sourceConfig, policy, cursor: previous?.cursor,
    trackedKeys: previous?.trackedKeys, now, reads: jiraReads,
  })
  const { records, issueFailures } = ingestIssues({ fetched, previous, sourceConfig, rosterPolicy, now })
  return persistBiSnapshot({ root, runId, records, issueFailures,
    queryEvidence: fetched.queryEvidence, now, io: biIO })
}

function ingestOne({ bundle, fetched, sourceConfig, rosterPolicy, now }) {
  const captured = requireBiCapture({ bundle, sourceConfig, policy })
  if (!admitsBiIssue(captured.issue, sourceConfig, policy)) return null
  const record = biRecord({ bundle: captured, sourceConfig, rosterPolicy,
    ownershipFields: fetched.ownershipFields, policy, now })
  return { ...record, row: applyBiOwnership(record.row, rosterPolicy, now) }
}

/**
 * Pure apart from the record builders: one bad issue no longer sinks the hour.
 * An issue whose capture or record fails is reported by key in issueFailures
 * and keeps its previous record (so it stays tracked and re-read next hour);
 * the other issues are ingested and notified. Only when EVERY candidate fails
 * does the hour fail, with the keys on the error for hour_refresh_incomplete.
 * Source metadata needing quarantine still fails the whole hour closed.
 */
function ingestIssues({ fetched, previous, sourceConfig, rosterPolicy, now }) {
  const candidates = fetched.issues.filter(({ issue }) => !clearlyNotBiIssue(issue ?? {}, policy))
  const records = []
  const issueFailures = []
  for (const bundle of candidates) {
    try {
      const record = ingestOne({ bundle, fetched, sourceConfig, rosterPolicy, now })
      if (record) records.push(record)
    } catch (error) {
      if (error?.code === BI_QUARANTINE_CODE) throw error // secrets fail the whole hour closed
      issueFailures.push({ issueKey: requestedKeyOf(bundle) ?? 'unknown',
        code: 'bi_issue_ingest_failed', message: String(error?.message ?? error) })
    }
  }
  if (issueFailures.length && issueFailures.length === candidates.length) {
    const error = new Error(`BI intake failed for every issue: ${issueFailures.map((f) => `${f.issueKey} (${f.message})`).join('; ')}`)
    error.issueFailures = issueFailures
    throw error
  }
  const kept = issueFailures.map((f) => previous?.records?.find((r) => r.issueKey === f.issueKey)).filter(Boolean)
  return { records: [...records, ...kept], issueFailures }
}
