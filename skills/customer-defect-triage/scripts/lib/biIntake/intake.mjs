import { join } from 'node:path'
import policy from '../../../config/bi-intake.json' with { type: 'json' }
import sourceDefaults from '../../../config/jira-source.json' with { type: 'json' }
import { discoverBi } from './discovery.mjs'
import { admitsBiIssue, BI_QUARANTINE_CODE, biRecord, clearlyNotBiIssue } from './record.mjs'
import { requireBiCapture } from './capture.mjs'
import { requestedKeyOf } from '../jiraSource/hydrate.mjs'
import { readHealthState, streakList } from '../deploy/issueHealth.mjs'
import { hourFailure, INGEST_FAILED, staleRecord, withStreaks } from './issueFailures.mjs'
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
  const state = await readHealthState(outputDir)
  const priorStreaks = Object.keys(state.streaks).length ? streakList(state) : previous?.issueFailures
  const { records, issueFailures } = ingestIssues({ fetched, previous, priorStreaks, sourceConfig, rosterPolicy, now })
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
 * One bad issue no longer sinks the hour (policy in issueFailures.mjs). A key
 * whose hydration (isolatable transport error), capture or record fails is
 * reported in issueFailures and keeps its previous record, marked stale; the
 * other issues are ingested and notified. The whole hour still fails when every
 * candidate fails, when a failure has no key, or on quarantine.
 */
function ingestIssues({ fetched, previous, priorStreaks, sourceConfig, rosterPolicy, now }) {
  const candidates = fetched.issues.filter(({ issue }) => !clearlyNotBiIssue(issue ?? {}, policy))
  const records = []
  const failed = [...(fetched.transportFailures ?? [])]
  for (const bundle of candidates) {
    try {
      const record = ingestOne({ bundle, fetched, sourceConfig, rosterPolicy, now })
      if (record) records.push(record)
    } catch (error) {
      if (error?.code === BI_QUARANTINE_CODE) throw error // secrets fail the whole hour closed
      failed.push({ issueKey: requestedKeyOf(bundle), code: INGEST_FAILED, message: String(error?.message ?? error) })
    }
  }
  const issueFailures = withStreaks(failed, priorStreaks, now)
  if (issueFailures.some((f) => !f.issueKey)) {
    throw hourFailure('BI intake failed for an issue with no key; it cannot be tracked, so the hour fails', issueFailures)
  }
  const ingestFailures = issueFailures.length - (fetched.transportFailures?.length ?? 0)
  if (issueFailures.length && records.length === 0 && ingestFailures === candidates.length) {
    throw hourFailure(`BI intake failed for every issue: ${issueFailures.map((f) => `${f.issueKey} (${f.message})`).join('; ')}`, issueFailures)
  }
  const kept = issueFailures.map((f) => staleRecord(previous, f, now)).filter(Boolean)
  return { records: [...records, ...kept], issueFailures }
}
