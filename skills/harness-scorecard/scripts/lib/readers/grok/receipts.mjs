// One receipt per Grok source (grok-summary-json, grok-hand-report, grok-fix-artifacts). Pure.
// A source is 'partial' when any of its files was quarantined, a Review Bot summary carried
// counts only (TC data missing that day), or a summary's failed-job count did not reconcile.
// Raw Jenkins view dumps are counts-only by nature (no review existed yet) and do not count.
// Notes the metrics already handle (page revisions, wildcard TC ids) stay listed but do not count.
// The Review Bot source covers both its summary JSON and its consolidated review pages.
import { familyOfRef } from '../../metrics/dims.mjs'

const SOURCES = {
  'grok-summary-json': ['summary', 'jenkins-view', 'review-html'],
  'grok-hand-report': ['hand-report'],
  'grok-fix-artifacts': ['implement', 'push', 'owner-summary', 'handoff'],
}

const baseRef = (ref) => ref.replace(/#L\d+$/, '')
// areview-publish-copy: an automation-review page in review-html/, skipped (readers/areview reads the run).
const PUBLISH_COPY = 'areview-publish-copy'
const HANDLED_NOTES = new Set(['TRIAGE_REVISED_ON_PAGE', 'WILDCARD_TC_ID', 'NO_HAND_VERDICTS', PUBLISH_COPY])
const HAND_NOTES = new Set(['NO_HAND_VERDICTS'])
const notesFor = (sourceId, warnings) => {
  if (sourceId === 'grok-hand-report') return warnings.filter((w) => HAND_NOTES.has(w.reason))
  return sourceId === 'grok-summary-json' ? warnings.filter((w) => !HAND_NOTES.has(w.reason)) : []
}
const degrades = (note) => !HANDLED_NOTES.has(note.reason)

// A counts-only summary means TC data is missing that day, unless a review page covers the day.
const countsOnlySummaries = (files) => {
  const pages = new Set(files.filter((f) => f.kind === 'review-html' && f.parsed?.ok !== false && f.date).map((f) => `${f.date}|${f.parsed.family}`))
  return files
    .filter((f) => f.kind === 'summary' && (f.parsed.warnings ?? []).some((w) => w.reason === 'COUNTS_ONLY'))
    .filter((f) => !pages.has(`${f.date}|${familyOfRef(f.ref, f.parsed.view ?? '')}`))
    .map((f) => ({ ref: f.ref, reason: 'COUNTS_ONLY' }))
}

const publishNotes = (refs) => refs.map((ref) => ({ ref, reason: PUBLISH_COPY }))

export const buildReceipts = ({ parsed, quarantine, warnings, dayCounts, publishCopies = [], startedAt, finishedAt }) =>
  Object.entries(SOURCES).map(([sourceId, kinds]) => {
    const files = parsed.filter((f) => kinds.includes(f.kind))
    const refs = new Set(files.map((f) => f.ref))
    const own = quarantine.filter((q) => refs.has(baseRef(q.ref)) || kinds.includes(q.kind) || (sourceId === 'grok-summary-json' && /\.(tgz|tar\.gz)$/.test(q.ref)))
    const notes = [...(sourceId === 'grok-summary-json' ? [...countsOnlySummaries(files), ...publishNotes(publishCopies)] : []), ...notesFor(sourceId, warnings)]
    return {
      sourceId, startedAt, finishedAt,
      status: own.length || notes.some(degrades) ? 'partial' : 'ok',
      itemsRead: files.length, itemsExpected: null,
      quarantined: own, warnings: notes, error: null,
      ...(sourceId === 'grok-summary-json' ? { dayCounts } : {}),
    }
  })
