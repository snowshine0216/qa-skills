// The escape codebook (SPEC-stage-3 §5). Pure: markdown → { signed, signedOn, codes }.
// Format: a table with the columns `code | label | definition` (extra columns are ignored) and a
// line `Signed: owner, YYYY-MM-DD`. Only a signed file with at least one code is a codebook.
import { isIsoDate } from '../ledger/schema.mjs'

// "Codebook: not yet (k of about 10 confirmed escapes)".
export const CODEBOOK_TARGET = 10
export const NOT_CODED = 'not-coded'
export const CODE_RETIRED = 'code-retired'

const CODE = /^[a-z][a-z0-9-]*$/
const SIGNED = /^\s*(?:[-*]\s+)?Signed:\s*owner,\s*(\S+)\s*$/im
const COLUMNS = ['code', 'label', 'definition']

const cells = (line) => line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim())
const isTableLine = (line) => line.trim().startsWith('|')
const isSeparator = (line) => /^\|?[\s:|-]+\|?$/.test(line.trim())
const unquote = (text) => text.replace(/^`(.*)`$/, '$1').trim()

const headerIndex = (lines) => lines.findIndex((line) => {
  if (!isTableLine(line)) return false
  const names = cells(line).map((c) => c.toLowerCase())
  return COLUMNS.every((name) => names.includes(name))
})

const bodyLines = (lines, start) => {
  const end = lines.findIndex((line, i) => i > start && !isTableLine(line))
  return lines.slice(start + 1, end === -1 ? lines.length : end).filter((line) => !isSeparator(line))
}

const toCode = (positions) => (line) => {
  const row = cells(line)
  const [code, label, definition] = positions.map((p) => unquote(row[p] ?? ''))
  return { code, label, definition }
}

const firstOfEach = (codes) => codes.filter((c, i) => codes.findIndex((o) => o.code === c.code) === i)

const parseCodes = (markdown) => {
  const lines = markdown.split('\n')
  const header = headerIndex(lines)
  if (header === -1) return []
  const names = cells(lines[header]).map((c) => c.toLowerCase())
  const rows = bodyLines(lines, header).map(toCode(COLUMNS.map((name) => names.indexOf(name))))
  return firstOfEach(rows.filter((c) => CODE.test(c.code) && c.label))
}

// isIsoDate throws on an impossible date (2026-13-40), so a parseable day is checked first.
const realDay = (date) => !Number.isNaN(Date.parse(`${date}T00:00:00Z`)) && isIsoDate(date)

const signatureDate = (markdown) => {
  const date = SIGNED.exec(markdown)?.[1] ?? null
  return date && realDay(date) ? date : null
}

export const parseCodebook = (markdown) => {
  const text = typeof markdown === 'string' ? markdown : ''
  const signedOn = signatureDate(text)
  return { signed: signedOn !== null, signedOn, codes: parseCodes(text) }
}

// Unsigned, codeless or missing → null: the metric and the queue treat that as "no codebook".
export const codebookOrNull = (markdown) => {
  const parsed = parseCodebook(markdown)
  return parsed.signed && parsed.codes.length ? parsed : null
}

// Where one escape counts under a codebook: its code, code-retired, or not-coded.
export const codeBucket = (codebook, escapeCode) => {
  if (!escapeCode) return NOT_CODED
  return codebook.codes.some((c) => c.code === escapeCode) ? escapeCode : CODE_RETIRED
}

// The page's codebook line: signed or "not yet (confirmed of about target)".
export const codebookStatus = (codebook, confirmedCount) => ({
  signed: Boolean(codebook),
  signedOn: codebook?.signedOn ?? null,
  confirmed: confirmedCount,
  target: CODEBOOK_TARGET,
  codes: (codebook?.codes ?? []).map(({ code, label }) => ({ code, label })),
})
