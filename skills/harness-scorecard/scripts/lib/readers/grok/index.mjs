// readGrok: ~/Work/qa-runs → { rows, quarantine, warnings, receipts, notes, jiraKeyCandidates }.
// I/O edge; everything it calls after reading is pure. Read-only on the root.
import { join } from 'node:path'
import { classifyFile } from './classify.mjs'
import { expandArchive } from './files.mjs'
import { readCandidate, walkFiles } from '../shared/files.mjs'
import { parseCandidate } from './parse.mjs'
import { assembleRows } from './assemble.mjs'
import { buildReceipts } from './receipts.mjs'
import { extractJiraKeys } from '../shared/jiraKeys.mjs'

const SKIPPED = new Set(['ignore', 'archive', 'verification-report', 'helper', 'superseded', 'areview-publish-copy'])

const expandArchives = (root, archiveRels, extractRoot) => {
  const results = archiveRels.map((rel) => ({ rel, ...expandArchive(root, rel, extractRoot) }))
  const count = (outcome) => results.filter((r) => r.outcome === outcome).length
  return {
    members: results.flatMap((r) => r.members),
    quarantine: results.filter((r) => r.outcome === 'rejected').map((r) => ({ ref: r.rel, reason: r.reason, detail: null })),
    notes: { extracted: count('extracted'), reused: count('reused'), noReviewFiles: count('noReviewFiles'), rejected: count('rejected') },
  }
}

// A file that cannot be read safely becomes a quarantine entry, never a crash or a silent skip.
const safeRead = (f) => {
  try {
    return { ...f, ...readCandidate(f.abs) }
  } catch (error) {
    return { ...f, refused: /^CANDIDATE_/.test(error.message) ? error.message : 'UNREADABLE' }
  }
}

// Folder files win over archive members with the same content; then ref order.
const dedupeByHash = (files) => {
  const sorted = [...files].sort((a, b) => Number(a.ref.includes('!')) - Number(b.ref.includes('!')) || a.ref.localeCompare(b.ref))
  const kept = sorted.reduce((map, f) => (map.has(f.hash) ? map : new Map(map).set(f.hash, f)), new Map())
  return { files: [...kept.values()], duplicates: sorted.length - kept.size }
}

export const readGrok = ({ root, extractRoot, readAt = new Date().toISOString() }) => {
  const startedAt = new Date().toISOString()
  const rels = walkFiles(root).map((rel) => ({ rel, kind: classifyFile(rel) }))
  const archives = expandArchives(root, rels.filter((f) => f.kind === 'archive').map((f) => f.rel), extractRoot)
  const located = [
    ...rels.map((f) => ({ ref: f.rel, abs: join(root, f.rel), kind: f.kind })),
    ...archives.members.map((m) => ({ ...m, kind: classifyFile(m.ref) })),
  ]
  const reads = located.filter((f) => !SKIPPED.has(f.kind)).map(safeRead)
  const { files, duplicates } = dedupeByHash(reads.filter((r) => !r.refused))
  const parsed = files.map(parseCandidate)
  const assembled = assembleRows(parsed, readAt)
  const refused = reads.filter((r) => r.refused).map((r) => ({ ref: r.ref, reason: r.refused, detail: null, kind: r.kind }))
  const quarantine = [...archives.quarantine, ...refused, ...assembled.quarantine]
  const publishCopies = located.filter((f) => f.kind === 'areview-publish-copy').map((f) => f.ref).sort()
  return {
    ...assembled,
    quarantine,
    receipts: buildReceipts({ parsed, quarantine, warnings: assembled.warnings, dayCounts: assembled.dayCounts, publishCopies, startedAt, finishedAt: new Date().toISOString() }),
    notes: {
      files: parsed.reduce((acc, f) => ({ ...acc, [f.kind]: (acc[f.kind] ?? 0) + 1 }), {}),
      duplicates, verificationReports: located.filter((f) => f.kind === 'verification-report').length,
      helperFiles: located.filter((f) => f.kind === 'helper').length, archives: archives.notes,
      superseded: located.filter((f) => f.kind === 'superseded').length, areviewPublishCopies: publishCopies.length,
    },
    jiraKeyCandidates: [...new Set(files.flatMap((f) => extractJiraKeys(f.text)))].sort(),
  }
}
