// `Failed Spec Files:` block and `Failed test cases:` list → TC ids per spec. Pure.
// Shorthand (`TC1_04 / _05`, `TC1_03/04`, `TC1_02-05`) is expanded to full ids; tokens that
// cannot be expanded (wildcards, junk) are reported in `unexpanded`, never as ids.
import { toLines, splitAt } from './lines.mjs'

const SPEC_FILES = /^Failed Spec Files:\s*$/
const TEST_CASES = /^Failed test cases:\s*$/
const SPEC_HEADER = /^(\S.*?)\((\d+) failed\)\s*$/
const TC_ITEM = /^-\s+(.+?)\s*$/
const FULL_ID = /^([A-Za-z][A-Za-z0-9]*-?\d+)(?:_(\d+)(?:-(\d+))?)?$/
const SUFFIX = /^_?(\d+)(?:-(\d+))?$/
const MAX_RANGE = 100

const suffixRange = (base, from, to) => {
  if (to === undefined) return [`${base}_${from}`]
  const [a, b] = [Number(from), Number(to)]
  if (b < a || b - a > MAX_RANGE) return null
  return Array.from({ length: b - a + 1 }, (_, k) => `${base}_${String(a + k).padStart(from.length, '0')}`)
}

const headIds = (head, hasMore) => {
  const [, base, from, to] = head
  if (from === undefined) return hasMore ? null : [base]
  return suffixRange(base, from, to)
}

const restIds = (base, part) => {
  const m = SUFFIX.exec(part)
  return m ? suffixRange(base, m[1], m[2]) : null
}

/** One id token, possibly shorthand → `{ ids, unexpanded }`. */
export const expandTcToken = (token) => {
  const parts = token.split('/').map((p) => p.trim())
  const head = FULL_ID.exec(parts[0])
  if (!head) return { ids: [], unexpanded: [token] }
  const groups = [headIds(head, parts.length > 1), ...parts.slice(1).map((p) => restIds(head[1], p))]
  const ids = groups.filter(Boolean).flat()
  return { ids, unexpanded: groups.includes(null) ? [token] : [] }
}

const expandAll = (tokens, line) => {
  const results = tokens.map(expandTcToken)
  return {
    ids: results.flatMap((r) => r.ids),
    unexpanded: results.flatMap((r) => r.unexpanded.map((token) => ({ token, line }))),
  }
}

const blockEntries = (lines, start) => {
  const end = lines.findIndex((t, i) => i > start && !SPEC_HEADER.test(t) && !TC_ITEM.test(t))
  return lines.slice(start + 1, end < 0 ? lines.length : end).map((text, k) => ({ text, line: start + k + 2 }))
}

const specGroup = ([header, ...items]) => {
  const [, spec, count] = SPEC_HEADER.exec(header.text)
  const expanded = items.map((it) => expandAll([TC_ITEM.exec(it.text)[1]], it.line))
  return {
    entry: { spec, failedCount: Number(count), tcIds: expanded.flatMap((e) => e.ids), line: header.line },
    unexpanded: expanded.flatMap((e) => e.unexpanded),
  }
}

const parseBySpec = (lines) => {
  const start = lines.findIndex((t) => SPEC_FILES.test(t))
  if (start < 0) return { bySpec: [], unexpanded: [] }
  const groups = splitAt(blockEntries(lines, start), (e) => SPEC_HEADER.test(e.text)).map(specGroup)
  return { bySpec: groups.map((g) => g.entry), unexpanded: groups.flatMap((g) => g.unexpanded) }
}

const parseTestCases = (lines) => {
  const start = lines.findIndex((t) => TEST_CASES.test(t))
  const index = start + 1
  if (start < 0 || !lines[index]?.trim()) return { ids: [], unexpanded: [], line: null }
  const tokens = lines[index].split(',').map((t) => t.trim()).filter(Boolean)
  return { ...expandAll(tokens, index + 1), line: index + 1 }
}

/** @returns {{ bySpec, failedTestCases: string[], failedTestCasesLine: number|null, unexpanded }} */
export const parseFailedSpecFiles = (raw) => {
  const lines = toLines(raw)
  const specs = parseBySpec(lines)
  const cases = parseTestCases(lines)
  return {
    bySpec: specs.bySpec,
    failedTestCases: cases.ids,
    failedTestCasesLine: cases.line,
    unexpanded: [...specs.unexpanded, ...cases.unexpanded],
  }
}
