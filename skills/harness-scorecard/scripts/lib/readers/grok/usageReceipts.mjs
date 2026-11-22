// Grok bot usage receipts in ~/Work/qa-runs (SPEC-stage-2-receipts §4.4): each bot saves
// `grok usage <session-id>` as `<report folder>/usage/<bot>-<session-id>.json`, or the error text
// as `…/usage/<bot>-<session-id>.error.txt`. `parseReceiptRef` and `dedupeReceipts` are pure;
// `findUsageReceipts` walks folders and archives (read-only on the root; archives are extracted
// into extractRoot exactly like the Grok reader does, so an archive already extracted is reused).
import { join } from 'node:path'
import { classifyFile, dateFromPath } from './classify.mjs'
import { expandArchive } from './files.mjs'
import { readCandidate, walkFiles } from '../shared/files.mjs'

const RECEIPT_NAME = /^(review|test|fix)-([A-Za-z0-9._-]{1,128}?)(\.error\.txt|\.json)$/
const MAX_RECEIPT_BYTES = 5 * 1024 * 1024

// ref: path under the qa-runs root; archive members are `<archive>!<inner path>`.
// → { bot, sessionId, isError, folderRef, reportDay } or null when it is not a receipt.
export const parseReceiptRef = (ref) => {
  const parts = String(ref).split('/')
  const match = parts.at(-1).match(RECEIPT_NAME)
  if (!match || parts.at(-2) !== 'usage' || parts.length < 3) return null
  const folderRef = parts.slice(0, -2).join('/')
  return { bot: match[1], sessionId: match[2], isError: match[3] === '.error.txt', folderRef, reportDay: dateFromPath(folderRef) }
}

const inArchive = (ref) => ref.includes('!')

// One receipt per (session, content): a folder copy beats the same file inside an archive.
export const dedupeReceipts = (receipts) => {
  const sorted = [...receipts].sort((a, b) => Number(inArchive(a.ref)) - Number(inArchive(b.ref)) || a.ref.localeCompare(b.ref))
  const kept = sorted.reduce((map, r) => {
    const key = `${r.sessionId}\u0000${r.hash}`
    return map.has(key) ? map : new Map(map).set(key, r)
  }, new Map())
  const unique = [...kept.values()].sort((a, b) => a.ref.localeCompare(b.ref))
  return { receipts: unique, duplicates: sorted.length - unique.length }
}

const safeWalk = (root) => {
  try {
    return walkFiles(root)
  } catch {
    return []
  }
}

const isReceiptRef = (ref) => parseReceiptRef(ref) !== null

const archiveReceipts = (root, rels, extractRoot) => {
  const results = rels.map((rel) => expandArchive(root, rel, extractRoot, isReceiptRef))
  return {
    located: results.flatMap((r) => r.members).filter((m) => isReceiptRef(m.ref)),
    withReceipts: results.filter((r) => r.outcome === 'extracted' || r.outcome === 'reused').length,
    rejected: results.filter((r) => r.outcome === 'rejected').length,
  }
}

const readReceipt = ({ ref, abs }, maxBytes) => {
  const meta = parseReceiptRef(ref)
  try {
    const { text, hash } = readCandidate(abs, { maxBytes })
    return { receipt: { ...meta, ref, hash, ...(meta.isError ? { error: text } : { json: text }) } }
  } catch (error) {
    return { quarantine: { ref, reason: 'RECEIPT_UNREADABLE', detail: /^CANDIDATE_/.test(error.message) ? error.message : 'UNREADABLE' } }
  }
}

// → { receipts: [{ bot, sessionId, isError, folderRef, reportDay, ref, hash, json | error }], quarantine, notes }
export const findUsageReceipts = ({ root, extractRoot, maxBytes = MAX_RECEIPT_BYTES }) => {
  const rels = safeWalk(root)
  const archives = archiveReceipts(root, rels.filter((rel) => classifyFile(rel) === 'archive'), extractRoot)
  const located = [...rels.filter(isReceiptRef).map((ref) => ({ ref, abs: join(root, ref) })), ...archives.located]
  const reads = located.map((f) => readReceipt(f, maxBytes))
  const { receipts, duplicates } = dedupeReceipts(reads.flatMap((r) => (r.receipt ? [r.receipt] : [])))
  return {
    receipts,
    quarantine: reads.flatMap((r) => (r.quarantine ? [r.quarantine] : [])),
    notes: { receipts: receipts.length, duplicates, archivesWithReceipts: archives.withReceipts, archivesRejected: archives.rejected },
  }
}
