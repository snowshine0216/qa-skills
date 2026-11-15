// Fix Bot artifacts → fix-progress facts. Pure. These files are bot-written free text, so only
// well-anchored facts are extracted; anything else stays null (unknown), never false.
import { markdownTables } from './markdownTables.mjs'
import { extractTcIds } from './tcIds.mjs'

const SAFETY_FLAGS = new Set(['assertion_removed', 'assertion_loosened', 'wait_or_sleep_added', 'retry_added', 'test_skipped', 'timeout_increased', 'product_code_touched'])
const TITLE = /^#\s*[A-Z_]*SUMMARY\s*—\s*(.+?)\s*—\s*(\d{4}-\d{2}-\d{2})\s*$/m
// Free-form titles: "# Cancel TC99428_01/_06 implement summary — 2026-10-28 (Asia/Shanghai)".
const LOOSE_TITLE = /^#\s*(.+?)\s*—\s*(\d{4}-\d{2}-\d{2})\b.*$/m

const reruns = (text) => (String(text).match(/(\d)\/3/) ?? [])[1]
const asReruns = (n) => (n === undefined ? null : `${n}/3`)

// ── handoff pack matrix ───────────────────────────────────────────────────────
const statusOf = (cell) => {
  if (/\bHOLD\b/i.test(cell)) return 'hold'
  if (/\bPRODUCT\b/.test(cell)) return 'product'
  if (/\bDone\b/i.test(cell)) return 'done'
  if (/\bImplemented\b/i.test(cell)) return 'implemented'
  return 'unknown'
}

const perTcReruns = (tc, cell) => {
  const suffix = (tc.match(/_(\d+)$/) ?? [])[1]
  if (!suffix) return undefined
  return (cell.match(new RegExp('`_' + suffix + '`[^0-9/]{0,6}(\\d)/3')) ?? [])[1]
}

const stepOf = (status, localReruns) => {
  if (status === 'hold') return null
  if (localReruns === '3/3') return 'local-green'
  if (localReruns || status === 'implemented' || status === 'done') return 'implemented'
  return null
}

const matrixRow = ({ cells: [item = '', status = ''], line }) => {
  const tcs = extractTcIds(item)
  const s = statusOf(status)
  if (tcs.length === 0) return { quarantine: { line, reason: 'NO_TC_ID', bounced: s === 'product', text: item.slice(0, 120) } }
  return {
    items: tcs.map((tc) => {
      const localReruns = asReruns(perTcReruns(tc, status) ?? (s === 'hold' ? undefined : reruns(status)))
      return { tc, status: s, localReruns, step: stepOf(s, localReruns), bounced: s === 'product', line }
    }),
  }
}

export const parseHandoffMatrix = (text) => {
  const rows = markdownTables(text)
    .filter((t) => t.header.some((h) => /item/.test(h)) && t.header.some((h) => /status/.test(h)))
    .flatMap((t) => t.rows.map(matrixRow))
  return { items: rows.flatMap((r) => r.items ?? []), quarantine: rows.filter((r) => r.quarantine).map((r) => r.quarantine) }
}

// ── IMPLEMENT_SUMMARY / PUSH_SUMMARY ──────────────────────────────────────────
const title = (text) => String(text).match(TITLE)
const looseTitle = (text) => String(text).match(LOOSE_TITLE)
// TC ids from a table whose first column is the TC (| TC | … |); other tables name siblings.
const tcTableIds = (text) => extractTcIds(markdownTables(text).filter((t) => /^(tcs?|case)$/.test(t.header[0] ?? ''))
  .flatMap((t) => t.rows.map((r) => r.cells[0] ?? '')).join('\n'))
// Strict title first, then the free-form title, then a TC table.
const tcsOf = (text, strictIds) => {
  if (strictIds.length) return strictIds
  const loose = extractTcIds(looseTitle(text)?.[1] ?? '')
  return loose.length ? loose : tcTableIds(text)
}
const dateOf = (text, t) => (t ? t[2] : looseTitle(text)?.[2] ?? null)
const backtickAfter = (text, label) => (String(text).match(new RegExp(`${label}[^\\n\`]*\`([^\`]+)\``, 'i')) ?? [])[1] ?? null
const gateRow = (text, pattern) => markdownTables(text).flatMap((t) => t.rows).find((r) => pattern.test(r.cells[0] ?? ''))

const approvalOf = (row) => (!row ? null : /\btrue\b/i.test(row.cells[1] ?? '') ? true : /\bfalse\b/i.test(row.cells[1] ?? '') ? false : null)

const localRerunsOf = (row) => {
  if (!row) return null
  const result = row.cells[1] ?? ''
  if (reruns(result)) return asReruns(reruns(result))
  return /all\s*👉✅|all pass/i.test(result) ? asReruns(reruns(row.cells[0]) ?? '3') : null
}

const pushedOf = (text) => (/push\/PR not done|not pushed/i.test(text) ? false : /\bpushed\b|\/pull\/\d+/i.test(text) ? true : null)

export const parseImplementSummary = (text) => {
  const t = title(text)
  const local = gateRow(text, /local wdio/i)
  const safety = gateRow(text, /safety-scan/i)
  return {
    job: t ? (t[1].match(/^([A-Za-z0-9_-]+)/) ?? [])[1] ?? null : null,
    date: dateOf(text, t),
    branch: backtickAfter(text, '\\|\\s*Branch\\s*\\|'),
    approved: approvalOf(gateRow(text, /approval/i)),
    safetyFlags: safety ? [...(safety.cells[1] ?? '').matchAll(/`([a-z_]+)`/g)].map((m) => m[1]).filter((f) => SAFETY_FLAGS.has(f)) : [],
    localReruns: localRerunsOf(local),
    pushed: pushedOf(text),
    tcs: tcsOf(text, extractTcIds([t?.[1] ?? '', local?.cells[0] ?? ''].join(' '))),
  }
}

// Plan-only and pack summaries name the TCs they ask about in table rows (`| failedTcs | … |`,
// `| # | Case | … |`) and section headings; prose is ignored (it mentions unrelated TCs).
const planOnlyTcs = (text) => {
  const lines = String(text).split('\n')
  const tableCells = lines.filter((l) => /^\|.*\|\s*$/.test(l) && !/^\|[\s|:-]+\|\s*$/.test(l))
  const headings = lines.filter((l) => /^#{2,3}\s/.test(l))
  return extractTcIds([...tableCells, ...headings].join('\n'))
}

export const parseOwnerSummary = (text) => {
  const t = title(text)
  const gate = String(text).match(/approval\.approved\s*=\s*(true|false)/)
  const fromTitle = extractTcIds(t?.[1] ?? '')
  return { tcs: fromTitle.length ? fromTitle : planOnlyTcs(text), approved: gate ? gate[1] === 'true' : null, date: t ? t[2] : null }
}

export const parsePushSummary = (text) => {
  const t = title(text)
  const pr = (String(text).match(/\/pull\/(\d+)/) ?? String(text).match(/PR\s*#(\d+)/) ?? [])[1]
  return {
    pr: pr ? Number(pr) : null,
    branch: backtickAfter(text, 'Branch'),
    date: dateOf(text, t),
    tcs: tcsOf(text, extractTcIds(t?.[1] ?? '')),
  }
}
