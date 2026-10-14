import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { sha256 } from '../sha256.mjs'
import { canonicalJson } from '../canonical-json.mjs'

export const BI_SNAPSHOT_SCHEMA = 'customer-defect-triage/bi-snapshot/v1'
const digest = (value) => sha256(canonicalJson(value))

export async function atomicJson(path, value, io = {}) {
  const fs = { mkdir, writeFile, rename, ...io }
  await fs.mkdir(dirname(path), { recursive: true })
  const temporary = `${path}.${process.pid}.tmp`
  await fs.writeFile(temporary, `${JSON.stringify(value)}\n`)
  await fs.rename(temporary, path)
}

export async function readBiSnapshot(root) {
  try {
    const pointer = JSON.parse(await readFile(join(root, 'current.json'), 'utf8'))
    if (!/^run-\d{4}-\d{2}-\d{2}T\d{2}(?:-\d{2})?$/.test(pointer.runId)) {
      throw new Error('Invalid BI snapshot pointer')
    }
    const snapshotPath = join(root, 'runs', pointer.runId, 'source/snapshot.json')
    const snapshot = JSON.parse(await readFile(snapshotPath, 'utf8'))
    if (snapshot.schemaVersion !== BI_SNAPSHOT_SCHEMA || digest(snapshot) !== pointer.sha256) {
      throw new Error('Invalid BI durable snapshot')
    }
    return { ...snapshot, snapshotPath }
  } catch (error) {
    if (error.code === 'ENOENT') return null
    throw error
  }
}

export async function persistBiSnapshot({ root, runId, records, issueFailures = [], queryEvidence, now, io }) {
  // A failed issue stays tracked (re-read next hour) even without a prior record.
  const failedKeys = issueFailures.map((failure) => failure.issueKey) // intake fails the hour on a keyless failure
  const snapshot = {
    schemaVersion: BI_SNAPSHOT_SCHEMA, runId, records, queryEvidence,
    cursor: { watermark: now, bound: 'jira-account-zone' },
    trackedKeys: [...new Set([...records.map((record) => record.issueKey), ...failedKeys])],
    ...(issueFailures.length ? { issueFailures } : {}),
  }
  const snapshotPath = join(root, 'runs', runId, 'source/snapshot.json')
  await atomicJson(snapshotPath, snapshot, io)
  await atomicJson(join(root, 'current.json'), { runId, sha256: digest(snapshot) }, io)
  return { ...snapshot, snapshotPath }
}
