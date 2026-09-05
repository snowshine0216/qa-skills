import { join } from 'node:path'
import { writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { listRecords } from '../record/persist.mjs'

export const TEST_PLANNING_SCHEMA_VERSION = 'customer-defect-trends-test-planning/v1'

const FORBIDDEN = Object.freeze([
  { re: /INC\d+/, label: 'INC' },
  { re: /\bSN\d+/, label: 'SN' },
  { re: /customfield_10355/, label: 'customfield_10355' },
  { re: /hasServiceNowCase/, label: 'hasServiceNowCase' },
  { re: /Acme Fixture Co/, label: 'Acme Fixture Co' },
])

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
})

export function assertExportClean(payload) {
  const text = JSON.stringify(payload)
  for (const { re, label } of FORBIDDEN) {
    if (re.test(text)) throw new Error(`test-planning export must not contain ${label}`)
  }
  return payload
}

export function exportTestPlanning(records) {
  return {
    schemaVersion: TEST_PLANNING_SCHEMA_VERSION,
    records: (records ?? []).map(toExportRecord),
  }
}

export function testPlanningPath(outputRoot) {
  return join(outputRoot, 'exports', 'test-planning.json')
}

export async function writeTestPlanningExport(outputRoot) {
  const payload = assertExportClean(exportTestPlanning(await listRecords(outputRoot)))
  const path = testPlanningPath(outputRoot)
  await writeJsonAtomic(path, payload)
  return path
}
