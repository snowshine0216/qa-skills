import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { deriveTiming } from '../clock/timing.mjs'
import { writeCustomerIndex } from '../customer/index.mjs'
import { writeIssuePreview } from '../customer/preview.mjs'
import { writeRecord } from '../record/persist.mjs'
import { statusCategoryKey } from '../source/fields.mjs'
import {
  indexEntryFromIssue,
  previewEntryFromIssue,
  recordFromIssue,
} from '../source/refresh.mjs'
import { loadExistingRecord } from './previous.mjs'
import { assessmentPath, historyRoot, timingPath } from './store.mjs'

export async function createStagingDir(staging) {
  await mkdir(staging, { recursive: true })
}

export async function writeActiveRecords({ staging, issues, changelogs, config, previousRoot }) {
  const records = []
  for (const issue of issues) {
    const record = recordFromIssue({
      issue,
      existing: await loadExistingRecord(previousRoot, issue.key),
      changelog: changelogs[issue.key],
      config,
    })
    await writeRecord(staging, record)
    records.push(record)
  }
  return records
}

export async function copyInactiveHistory({ staging, inactive, previousRoot }) {
  for (const { key } of inactive) {
    const record = await loadExistingRecord(previousRoot, key)
    if (record) await writeRecord(historyRoot(staging), record)
    const assessment = await loadExistingAssessment(previousRoot, key)
    if (assessment) await writeJsonAtomic(assessmentPath(historyRoot(staging), key), assessment)
  }
}

async function loadExistingAssessment(root, key) {
  return await readJson(assessmentPath(root, key), null)
    ?? readJson(assessmentPath(historyRoot(root), key), null)
}

export async function writeActiveTiming({ staging, issues, changelogs, snapshotAt }) {
  for (const issue of issues) {
    const fields = issue.fields ?? {}
    await writeJsonAtomic(timingPath(staging, issue.key), deriveTiming({
      key: issue.key,
      created: fields.created,
      statusCategory: statusCategoryKey(fields),
      statusName: fields.status?.name,
      changelog: changelogs[issue.key],
      resolutiondate: fields.resolutiondate ?? null,
      snapshotAt,
    }))
  }
}

export async function writeReceipts(staging, searchReceipt, optionalReceipts) {
  await writeJsonAtomic(join(staging, 'receipts', 'search.json'), searchReceipt)
  await writeJsonAtomic(join(staging, 'receipts', 'optional.json'), optionalReceipts)
}

export async function writeLiveSurfaces(staging, issues, config) {
  await writeCustomerIndex(staging, issues.map((issue) => indexEntryFromIssue(issue, config)))
  await writeIssuePreview(staging, issues.map((issue) => previewEntryFromIssue(issue, config)))
}

export async function writePopulation(staging, payload) {
  await writeJsonAtomic(join(staging, 'population.json'), {
    schemaVersion: 'customer-defect-trends-population/v1',
    ...payload,
  })
}

export async function writeManifest(staging, payload) {
  await writeJsonAtomic(join(staging, 'refresh-manifest.json'), {
    schemaVersion: 'customer-defect-trends-refresh-manifest/v1',
    assessmentStatus: 'pending',
    assessmentIntegrated: false,
    fullRefreshComplete: false,
    ...payload,
  })
}
