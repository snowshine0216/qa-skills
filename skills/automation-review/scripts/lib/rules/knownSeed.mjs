// Seeding at cutover (SPEC-rule-engine "Known-issue registry"), pure: the KNOWN rows of a
// Grok review summary become `proposed` registry entries. The summary is untrusted data:
// only string and array fields are read, TC ids and job names are checked, notes are
// cleaned of markup and control characters. A seeded entry has no failure matcher
// (signature null, anyFailure false), so it cannot match until the owner adds one and
// activates it.
import { isValidTcId } from '../../../../../lib/qa-review/index.mjs'
import { DEFAULT_REVIEW_DAYS, addDays, addEntries } from './knownEdit.mjs'
import { JIRA_KEY } from './knownRegistry.mjs'

export const SEED_NOTE_MAX = 500
const JOB_NAME = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,199}$/
const ROW_ID = /^[\w.#-]{1,40}$/
const KEY_FIELDS = Object.freeze(['jira', 'jiraKey', 'jira_key', 'knownRef', 'known_ref'])
const KEY_IN_PARENS = /\(([A-Z][A-Z0-9]+-\d+)\)/
const KNOWN_KEY_IN_TEXT = /\bKNOWN\s*\(([A-Z][A-Z0-9]+-\d+)\)/i
const WONT_FIX = /\bwon['’]?t[\s-]?fix\b/i

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const text = (v) => (typeof v === 'string' ? v : '')
const isKnownRow = (row) => isObject(row) && /^\s*known\b/i.test(text(row.class))

const rowsOf = (doc) => {
  if (Array.isArray(doc?.failures)) return doc.failures
  return Array.isArray(doc) ? doc : null
}

const rowIdOf = (row, i) => {
  const id = String(row.id ?? row.cardId ?? '')
  return ROW_ID.test(id) ? id : `#${i}`
}

const testIdsOf = (row) => {
  const ids = [row.test_ids, row.testIds, row.tcIds].find(Array.isArray) ?? []
  return [...new Set(ids.filter(isValidTcId))]
}

/** Markup, control characters and template markers removed; whitespace collapsed; capped. */
export const cleanNote = (value) => {
  const plain = text(value).replace(/<[^>]*>/g, '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\{\{|\}\}/g, '')
  const flat = plain.replace(/\s+/g, ' ').trim()
  return flat.length > SEED_NOTE_MAX ? `${flat.slice(0, SEED_NOTE_MAX - 1)}…` : flat
}

const jiraOf = (row) => {
  const explicit = KEY_FIELDS.map((k) => row[k]).find((v) => typeof v === 'string' && JIRA_KEY.test(v))
  return explicit ?? KEY_IN_PARENS.exec(text(row.class))?.[1] ?? KNOWN_KEY_IN_TEXT.exec(text(row.notes ?? row.note))?.[1] ?? null
}

// jira when a key is named; wont-fix when the text says so; otherwise acceptable (whether
// the text says "acceptable" or not: the note is kept for the owner to judge at activation).
const reasonOf = (row, jira) => {
  if (jira) return 'jira'
  const words = `${text(row.notes ?? row.note)} ${text(row.hand_check ?? row.handCheck)}`
  return WONT_FIX.test(words) ? 'wont-fix' : 'acceptable'
}

const noteOf = (row, rowId, source) => {
  const hand = cleanNote(row.hand_check ?? row.handCheck)
  return cleanNote(row.notes ?? row.note) || (/\w/.test(hand) ? hand : '') || `Seeded from ${source} row ${rowId}.`
}

const proposal = (row, rowId, ids, opts) => {
  const jira = jiraOf(row)
  return {
    status: 'proposed',
    match: { caseKeys: ids.map((tc) => `${opts.adapter ?? 'wdio-jenkins'}:${row.job}:${tc}`), signature: null, anyFailure: false },
    reason: reasonOf(row, jira), jira, note: noteOf(row, rowId, opts.source),
    addedBy: 'seed', addedAt: opts.today, reviewBy: addDays(opts.today, DEFAULT_REVIEW_DAYS), source: { file: opts.source, row: rowId },
  }
}

const readRow = (row, i, opts) => {
  const rowId = rowIdOf(row, i)
  if (!JOB_NAME.test(text(row.job))) return { skipped: { row: rowId, reason: `job name ${JSON.stringify(text(row.job))} is not a Jenkins job name` } }
  const ids = testIdsOf(row)
  if (ids.length === 0) return { skipped: { row: rowId, reason: 'no valid test ids' } }
  return { proposal: proposal(row, rowId, ids, opts) }
}

/**
 * @param doc parsed Grok summary JSON (untrusted)
 * @param opts { today, source (file name), adapter? }
 * @returns {{ ok: true, proposals, skipped, ignoredRows } | { ok: false, error }}
 */
export const proposeFromSummary = (doc, opts) => {
  const rows = rowsOf(doc)
  if (!rows) return { ok: false, error: 'no failures rows in the summary' }
  const read = rows.map((row, i) => (isKnownRow(row) ? readRow(row, i, opts) : { ignored: true }))
  return {
    ok: true,
    proposals: read.flatMap((r) => (r.proposal ? [r.proposal] : [])),
    skipped: read.flatMap((r) => (r.skipped ? [r.skipped] : [])),
    ignoredRows: read.filter((r) => r.ignored).length,
  }
}

const tcKey = (match) => (match.caseKeys ?? (match.tcIds ?? []).map((tc) => `${match.job}:${tc}`)).toSorted().join('|')

// Proposals whose TC set is already in the registry (any status), or earlier in this file, are skipped.
const dedupe = (registry, proposals) =>
  proposals.reduce((acc, p) => {
    const key = tcKey(p.match)
    const existing = acc.seen.get(key)
    if (existing) return { ...acc, skipped: [...acc.skipped, { row: p.source.row, reason: `already in the registry as ${existing}` }] }
    return { ...acc, kept: [...acc.kept, p], seen: new Map([...acc.seen, [key, `row ${p.source.row}`]]) }
  }, { kept: [], skipped: [], seen: new Map(registry.entries.map((e) => [tcKey(e.match), e.id])) })

/** The registry with the summary's KNOWN rows added as proposed entries (sequential ids). */
export const seedRegistry = (registry, doc, opts) => {
  const out = proposeFromSummary(doc, opts)
  if (!out.ok) return out
  const { kept, skipped } = dedupe(registry, out.proposals)
  const added = addEntries(registry, kept)
  return { ok: true, registry: added.registry, proposed: added.added, skipped: [...out.skipped, ...skipped], ignoredRows: out.ignoredRows }
}
