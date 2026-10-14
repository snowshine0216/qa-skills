import { join } from 'node:path'
import policy from '../../../config/bi-intake.json' with { type: 'json' }
import sourceDefaults from '../../../config/jira-source.json' with { type: 'json' }
import { discoverBi } from './discovery.mjs'
import { admitsBiIssue, biRecord, clearlyNotBiIssue } from './record.mjs'
import { requireBiCapture } from './capture.mjs'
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
  const records = fetched.issues.filter(({ issue }) => !clearlyNotBiIssue(issue, policy))
    .map((bundle) => requireBiCapture({ bundle, sourceConfig, policy }))
    .filter(({ issue }) => admitsBiIssue(issue, sourceConfig, policy))
    .map((bundle) => biRecord({ bundle, sourceConfig, rosterPolicy,
      ownershipFields: fetched.ownershipFields, policy, now }))
    .map((record) => ({ ...record, row: applyBiOwnership(record.row, rosterPolicy, now) }))
  return persistBiSnapshot({ root, runId, records, queryEvidence: fetched.queryEvidence, now, io: biIO })
}
