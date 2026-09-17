import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { assessRecord } from '../../../lib/classification/assess.mjs'
import { readRecord, writeRecord } from '../../../lib/record/persist.mjs'
import { runRefresh } from '../../../lib/refresh/coordinator.mjs'
import { assessmentPath, snapshotDir } from '../../../lib/refresh/store.mjs'
import { unknownLookup } from '../../../lib/refresh/evidenceWrite.mjs'
import { readJson } from '../../../../../../lib/json-io.mjs'
import {
  adjacentCoverageLookup,
  exactUnexecutedLookup,
  matchingCitation,
} from '../../classification/fixtures/lookup.mjs'
import { baseRefresh, tempRoot } from '../harness.mjs'

export const KEY = 'BCFR-S001'
export const VERSIONS = Object.freeze({
  classifierVersion: 'customer-defect-trends-classifier/v1',
  promptVersion: 'none',
  rubricVersion: 'customer-defect-trends-rubric/v1',
  policyVersion: 'customer-defect-trends-policy/v1',
})

export function sidecarKeys(dir) {
  if (!existsSync(dir)) return []
  return readdirSync(dir).filter((name) => name.endsWith('.json')).map((name) => name.replace(/\.json$/, '')).sort()
}

export function sha256File(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex')
}

export function classifiedProposal(lookup, rcaValue, gist) {
  const identity = lookup.sources[0].identity
  return {
    deliverySurface: { values: ['Library-Report'], evidenceIds: [identity.id] },
    capability: { values: ['export'], evidenceIds: [identity.id] },
    rca: { value: rcaValue, gist, alternatives: [], evidenceIds: [identity.id] },
    citations: [matchingCitation(identity)],
    supportedClasses: [rcaValue],
  }
}

export function assessAll({ records, lookups, snapshotId, classified = {} }) {
  return records.map((record) => {
    const extra = classified[record.key]
    return assessRecord({
      key: record.key, snapshotId, lookup: lookups[record.key],
      proposal: extra?.proposal ?? {}, versions: VERSIONS,
    })
  })
}

export function lookupsFor(lookupByKey, cutoffAt) {
  return ({ key }) => lookupByKey[key] ?? unknownLookup({ key, cutoffAt })
}

export async function stampRca(root, snapshotId, rcaClass, gist, acceptedAt) {
  const staging = snapshotDir(root, snapshotId)
  const record = await readRecord(staging, KEY)
  await writeRecord(staging, {
    ...record, rcaClass, rcaGist: gist,
    overlay: { ...record.overlay, rcaAcceptedAt: acceptedAt },
  })
}

export function classifiedByKey(lookup, rcaClass, gist) {
  return { [KEY]: { proposal: classifiedProposal(lookup, rcaClass, gist) } }
}

export function runClassConflictRefresh(root, now, lookup, rcaClass, gist, overrides = {}) {
  return runRefresh(baseRefresh(root, {
    ...overrides, now, lookupEvidence: lookupsFor({ [KEY]: lookup }),
    assessRecords: (args) => assessAll({ ...args, classified: classifiedByKey(lookup, rcaClass, gist) }),
  }))
}

export async function finalizeChangedRcaEvidence(root, now, firstLookup, secondLookup, nextRcaClass = 'process-gap') {
  const first = await runClassConflictRefresh(
    root, now, firstLookup, 'missed-test', 'Adjacent export coverage omitted the filter permutation.',
  )
  await stampRca(root, first.snapshotId, 'missed-test', 'Human accepted missed-test.', '2026-08-01T00:00:00.000Z')
  return runClassConflictRefresh(
    root, now, secondLookup, nextRcaClass, 'Fresh evidence shows the exact planned scenario was not executed.',
  )
}

export async function expectRef01Conflict(root, now) {
  const firstLookup = adjacentCoverageLookup({ complaintKey: KEY })
  const secondLookup = exactUnexecutedLookup({ complaintKey: KEY })
  const first = await runClassConflictRefresh(
    root, now, firstLookup, 'missed-test', 'Adjacent export coverage omitted the filter permutation.',
  )
  const firstAssessment = await readJson(assessmentPath(snapshotDir(root, first.snapshotId), KEY))
  await stampRca(root, first.snapshotId, 'missed-test', 'Human accepted missed-test.', '2026-08-01T00:00:00.000Z')
  const second = await runClassConflictRefresh(
    root, now, secondLookup, 'process-gap', 'Exact planned scenario was never executed.',
  )
  const assessment = await readJson(assessmentPath(snapshotDir(root, second.snapshotId), KEY))
  return { firstAssessment, second, assessment, record: await readRecord(snapshotDir(root, second.snapshotId), KEY) }
}

export async function expectRef10Conflict(root, now) {
  const firstLookup = adjacentCoverageLookup({ complaintKey: KEY })
  const secondLookup = exactUnexecutedLookup({ complaintKey: KEY })
  const first = await runClassConflictRefresh(
    root, now, firstLookup, 'missed-test', 'Adjacent export coverage omitted the filter permutation.',
  )
  await stampRca(root, first.snapshotId, 'missed-test', 'Human accepted missed-test.', '2026-08-01T00:00:00.000Z')
  const second = await runClassConflictRefresh(
    root, now, secondLookup, 'process-gap', 'Exact planned scenario was never executed.',
  )
  return { second, record: await readRecord(snapshotDir(root, second.snapshotId), KEY) }
}

export async function withAssessmentHarness(run) {
  const dirs = []
  try {
    return await run({ outputRoot: () => tempRoot(dirs) })
  } finally {
    dirs.forEach((dir) => rmSync(dir, { recursive: true, force: true }))
  }
}
