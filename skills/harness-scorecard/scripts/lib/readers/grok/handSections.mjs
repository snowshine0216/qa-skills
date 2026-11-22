// Section-style hand reports → per-TC verdicts. Pure. Complements the verdict tables in
// handReport.mjs for reports written as one heading per case:
//   "## Case 1 — TC85101 Prompt — **PASS SCRIPT**"         verdict in the heading
//   "## Case 1 — BCIN-6585_02 …" + "- **Verdict:** …"      verdict line in the section
//   "## Ask 1 — BCED-7586_11" + "| Hand | **PASS** |"       field table (Hand / Result, Classification)
//   "# HAND-REPORT — TC91429_03" + "## Classification"     single-TC report, verdict in that section
//   (or a nested "### Overall verdict: **PASS SCRIPT**" heading)
// Only TC ids in a heading count (prose mentions unrelated TCs). No verdict found → nothing, never a guess.
import { markdownTables } from './markdownTables.mjs'
import { extractTcIds } from '../shared/tcIds.mjs'
import { extractJiraKeys } from '../shared/jiraKeys.mjs'
import { classVerdict, fallbackReason, normalizeVerdict } from '../areview/verdicts.mjs'

const HEADING = /^(#{1,4})\s+(.*)$/
const firstBold = (text) => (String(text).match(/\*\*([^*]+)\*\*/) ?? [])[1] ?? null

const headingsOf = (lines) => lines.flatMap((line, i) => {
  const m = line.match(HEADING)
  return m ? [{ level: m[1].length, text: m[2], index: i }] : []
})

// Own body: up to the next heading. Children: deeper headings before the next same-or-higher one.
const scopeOf = (headings, h, lineCount) => {
  const next = headings.find((o) => o.index > h.index)
  const end = headings.find((o) => o.index > h.index && o.level <= h.level)
  return {
    body: { from: h.index + 1, to: next ? next.index : lineCount },
    children: headings.filter((o) => o.index > h.index && (!end || o.index < end.index) && o.level > h.level),
  }
}

const slice = (lines, { from, to }) => lines.slice(from, to).join('\n')

const fromVerdictLine = (body) => (body.match(/\*\*Verdict:?\*\*:?\s*(.+)/i) ?? [])[1] ?? null

const fromFieldTable = (body) => {
  const rows = markdownTables(body).flatMap((t) => [t.header, ...t.rows.map((r) => r.cells)])
  const field = (pattern) => (rows.find((cells) => pattern.test(String(cells[0] ?? '').replace(/\*\*/g, '').trim())) ?? [])[1] ?? null
  const result = field(/^(hand|result)$/i)
  const cls = field(/^class(ification)?$/i)
  if (result) return normalizeVerdict(result, cls ?? '').ok ? { text: result, cls } : null
  return cls ? { text: cls, cls: null } : null
}

const fromClassificationChild = (lines, children, headings, lineCount) => {
  const child = children.find((c) => /^(\d+\.\s*)?(overall verdict|classification|verdict)\b/i.test(c.text) && extractTcIds(c.text).length === 0)
  return child ? firstBold(child.text) ?? firstBold(slice(lines, scopeOf(headings, child, lineCount).body)) : null
}

const verdictText = (lines, h, headings) => {
  const scope = scopeOf(headings, h, lines.length)
  const body = slice(lines, scope.body)
  return firstBold(h.text) ?? fromVerdictLine(body) ?? fromFieldTable(body) ?? fromClassificationChild(lines, scope.children, headings, lines.length)
}

const toVerdict = (found) => {
  const { text, cls } = typeof found === 'string' ? { text: found, cls: null } : found
  const normalized = cls ? normalizeVerdict(text, cls) : classVerdict(text)
  return normalized.ok ? { verdict: normalized.verdict, fallbackReason: normalized.verdict === 'fallback' ? fallbackReason(text) : null } : null
}

export const sectionVerdicts = (text) => {
  const lines = String(text ?? '').split('\n')
  const headings = headingsOf(lines)
  const found = headings.flatMap((h) => {
    const tcs = extractTcIds(h.text.replace(/\*\*[^*]+\*\*/g, ''))
    const raw = tcs.length ? verdictText(lines, h, headings) : null
    const verdict = raw ? toVerdict(raw) : null
    if (!verdict) return []
    const jiraKeys = extractJiraKeys(slice(lines, { from: h.index, to: scopeOf(headings, h, lines.length).body.to }))
    return tcs.map((tc) => ({ tc, ...verdict, line: h.index + 1, jiraKeys }))
  })
  return found.filter((v, i) => found.findIndex((o) => o.tc === v.tc) === i) // first verdict per TC wins
}

export const hasVerdictWords = (text) => /\*\*\s*(PASS|FAIL|PRODUCT|SCRIPT|INCONCLUSIVE|BLOCKED|ENV HOLD)\b/i.test(String(text ?? ''))
