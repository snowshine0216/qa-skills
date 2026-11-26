// hand/HAND-REPORT.md in the format first agreed for the Test Bot (docs/2026-11-14-claim-ledger/
// grok-bot-changes.md; SPEC-hand-check "Output"); no Grok parser reads it any more. Pure: `**When:** YYYY-MM-DD` and one table
// `| Case | IDs | Verdict | Class | Notes |`, one row per check (letters A, B, …). IDs = the
// representative TC, then the cluster siblings marked `(inherited)`; an earlier open call on the
// same TC is named in Notes. Class = the class on a FAIL, `—` otherwise. Cells never hold a pipe or
// a line break. There is no deferral line: every runnable check is done (batches, 2026-11-22).
// After the table, `**Not checked (a CI pass cleared the call):**` lists each cleared earlier call
// (owner decision A, #1263) as `- <tcId> (<caseId>): cleared by CI pass (<passRun>, <attribution>)`.
// The agent's notes lose <>[]()! and backticks and are capped at MAX_NOTES characters.
// SPEC-hand-check F1: a tool-gap verdict INCONCLUSIVE (unresolved <field>) adds `hand-check gap:
// <field>.` and a second dispatch names the first verdict. The caller scrubs secret values first.
import { runIdOfCaseId } from '../../../../../lib/qa-review/index.mjs'
import { gapField } from './evidence.mjs'

export const HAND_REPORT_FILE = 'hand/HAND-REPORT.md'

const cell = (text) => String(text ?? '').replace(/\|/g, '/').replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim()
export const MAX_NOTES = 300
// The agent's notes are page-derived text: no markdown link / image / HTML characters, capped.
const cleanNotes = (text) => String(text ?? '').replace(/[<>[\]()!`]/g, '').replace(/\s+/g, ' ').trim().slice(0, MAX_NOTES)
const letter = (i) => (i < 26 ? String.fromCharCode(65 + i) : `Z${i - 25}`)
const isFail = (verdict) => verdict.startsWith('FAIL ')
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`

const splitSiblings = (r) => {
  const run = runIdOfCaseId(r.caseId)
  return { cluster: r.siblings.filter((s) => runIdOfCaseId(s.caseId) === run), calls: r.siblings.filter((s) => runIdOfCaseId(s.caseId) !== run) }
}

const idsCell = (r) => {
  const { cluster } = splitSiblings(r)
  const inherited = [...new Set(cluster.map((s) => s.tcId))].filter((tc) => tc !== r.tcId)
  return [r.tcId, ...inherited.map((tc) => `${tc} (inherited)`)].join(', ')
}

const inheritText = (r) => {
  const { cluster, calls } = splitSiblings(r)
  const tcs = [...new Set(cluster.map((s) => s.tcId))].filter((tc) => tc !== r.tcId)
  const parts = [
    ...(tcs.length > 0 ? [`${tcs.join(', ')} ${tcs.length === 1 ? 'inherits' : 'inherit'} this verdict`] : []),
    ...(calls.length > 0 ? [`also settles the open call ${calls.map((s) => s.caseId).join(', ')}`] : []),
  ]
  return parts.length > 0 ? `${parts.join('; ')}.` : ''
}

const STATUS_TEXT = Object.freeze({
  'scope-violation': (r) => `Voided by the scope audit: ${plural(r.violations.length, 'action')} outside the allowed list (the agent said ${r.agentVerdict}).`,
  'invalid-output': () => 'The agent output failed validation (no repair round for hand checks).',
  'no-output': () => 'The agent wrote no output.',
  unresolved: () => 'Not dispatched.',
})

// Owner decision B: a check dispatched without an input says so (a BLOCKED one was not dispatched).
const unresolvedText = (r) => (r.status !== 'unresolved' && r.unresolved?.length > 0 ? `Dispatched with unresolved ${r.unresolved.join(', ')}.` : '')

const gapText = (r) => (gapField(r.verdict) ? `hand-check gap: ${gapField(r.verdict)}.` : '')
const retryText = (r) => (r.retryOf ? `Second dispatch: the first ended ${cleanNotes(r.firstVerdict)}.` : '')

const notesCell = (r) => cell([
  cleanNotes(r.notes), r.jira ? `${r.jira}.` : '', inheritText(r), unresolvedText(r), gapText(r), retryText(r), STATUS_TEXT[r.status]?.(r) ?? '',
].filter(Boolean).join(' '))

const row = (r, i) => `| ${letter(i)} | ${idsCell(r)} | ${cell(r.verdict)} | ${isFail(r.verdict) ? r.class : '—'} | ${notesCell(r)} |`

// #1263 owner decision A: the earlier calls a CI pass cleared, not checked, each with its reason.
const clearedLines = (cleared) => (cleared.length === 0 ? [] : [
  '**Not checked (a CI pass cleared the call):**',
  '',
  ...cleared.map((c) => `- ${cell(c.tcId)} (${cell(c.caseId)}): ${cell(c.reason)}`),
  '',
])

/**
 * @param {{ title, runId, when: 'YYYY-MM-DD', results: object[], cleared?: object[] (run.json hand.selection.cleared) }} input
 */
export const handReportMarkdown = ({ title, runId, when, results, cleared = [] }) => [
  `# HAND-REPORT — ${cell(title)} hand check, run ${runId}`,
  '',
  `**When:** ${when}`,
  '',
  '| Case | IDs | Verdict | Class | Notes |',
  '|---|---|---|---|---|',
  ...results.map(row),
  '',
  ...clearedLines(cleared),
].join('\n')
