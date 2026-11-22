// readFixJobs: output/qa-wdio-fix-jobs → { rows, quarantine, receipts, notes }. I/O edge: walks the
// root (symlinks are never followed), reads candidate files safely, then hands records to the pure
// builder. Read-only on the root; nothing under it is executed or written.
import { lstatSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { isIsoDate } from '../../ledger/schema.mjs'
import { readCandidate, walkFiles } from '../shared/files.mjs'
import { buildFixJobRows, DEFAULT_CUTOFF } from './fixJobs.mjs'

export const SOURCE_ID = 'qa-wdio-fix-jobs'
const MAX_BYTES = 5 * 1024 * 1024
const NAMED = Object.freeze({
  'fix_plan.json': 'plan', 'assertion_changes.json': 'assertion-table',
  'approval_source.txt': 'approval-source', 'model-routing-receipt.json': 'routing',
})
const EVENT_DIRS = new Set(['events', 'recorder-inputs'])
const NOT_A_JOB_DIR = new Set(['work', 'events', 'context'])
const DATE_IN_NAME = /(20\d{2})-?(\d{2})-?(\d{2})/

const kindOf = (dirs, name) => {
  if (NAMED[name]) return NAMED[name]
  if (!name.endsWith('.json') || dirs.length === 0) return 'ignore'
  if (name.startsWith('safety-scan')) return 'scan'
  return dirs.length === 1 || dirs.some((d) => EVENT_DIRS.has(d)) ? 'event' : 'ignore'
}

// The deepest folder name carrying a date (e.g. `archive-20261014`, `Job-20261027`).
const pathDateOf = (dirs) =>
  dirs.map((d) => DATE_IN_NAME.exec(d)).filter(Boolean).map((m) => `${m[1]}-${m[2]}-${m[3]}`).filter(isIsoDate).pop() ?? null

// A plan's job, from the folder that holds `work/`, only when the name looks like a Jenkins job.
const folderJobOf = (dirs) => {
  const name = dirs.filter((d) => !NOT_A_JOB_DIR.has(d) && !/^archive-/.test(d)).at(-1)
  const job = name?.replace(/-\d{8}.*$/, '')
  return job && /^[A-Z][A-Za-z0-9_]*$/.test(job) ? job : null
}

// Pure: a path relative to the root → { kind, folder, pathDate, folderJob }.
export const describeRef = (rel) => {
  const parts = rel.split('/')
  const dirs = parts.slice(0, -1)
  return { kind: kindOf(dirs, parts.at(-1)), folder: dirs[0] ?? '.', pathDate: pathDateOf(dirs), folderJob: folderJobOf(dirs) }
}

// The parser message names a position, never the file's text.
const jsonErrorDetail = (error) => String(error.message).split('"')[0].replace(/[\s,]+$/, '')

export const parseRecord = ({ text, ...record }) => {
  if (record.kind === 'approval-source') return { record: { ...record, data: text } }
  try {
    return { record: { ...record, data: JSON.parse(text) } }
  } catch (error) {
    return { quarantine: [{ ref: record.ref, reason: 'INVALID_JSON', detail: jsonErrorDetail(error) }] }
  }
}

const readRecord = (root, { rel, ...described }) => {
  const ref = `${SOURCE_ID}/${rel}`
  try {
    const abs = join(root, rel)
    const { text, hash } = readCandidate(abs, { maxBytes: MAX_BYTES })
    return parseRecord({ ...described, ref, hash, text, mtimeDate: lstatSync(abs).mtime.toISOString().slice(0, 10) })
  } catch (error) {
    return { quarantine: [{ ref, reason: /^CANDIDATE_/.test(error.message) ? error.message : 'UNREADABLE', detail: null }] }
  }
}

const isDirectory = (path) => {
  try {
    return statSync(path).isDirectory()
  } catch {
    return false
  }
}

const receiptOf = ({ startedAt, status, itemsRead, quarantine, reason = null }) => ({
  sourceId: SOURCE_ID, startedAt, finishedAt: new Date().toISOString(), status, itemsRead, itemsExpected: null,
  quarantined: quarantine, warnings: reason ? [{ reason }] : [], error: null,
})

export const readFixJobs = ({ root, readAt = new Date().toISOString(), cutoff = DEFAULT_CUTOFF }) => {
  const startedAt = new Date().toISOString()
  if (!isDirectory(root)) {
    return { rows: [], quarantine: [], receipts: [receiptOf({ startedAt, status: 'unavailable', itemsRead: 0, quarantine: [], reason: 'ROOT_MISSING' })], notes: { rootMissing: true } }
  }
  const located = walkFiles(root).map((rel) => ({ rel, ...describeRef(rel) })).filter((f) => f.kind !== 'ignore')
  const reads = located.map((f) => readRecord(root, f))
  const records = reads.flatMap((r) => (r.record ? [r.record] : []))
  const built = buildFixJobRows(records, { readAt, cutoff })
  const quarantine = [...reads.flatMap((r) => r.quarantine ?? []), ...built.quarantine]
  return {
    rows: built.rows,
    quarantine,
    receipts: [receiptOf({ startedAt, status: quarantine.length ? 'partial' : 'ok', itemsRead: records.length, quarantine })],
    notes: { ...built.notes, rootMissing: false, filesRead: records.length, cutoff },
  }
}
