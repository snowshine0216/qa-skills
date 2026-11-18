// Failure inventory of one console: failed TCs (with their Failed Detail entry and
// one normalized spec path), specs that failed with no TC list, unexpanded tokens. Pure.
import { parseFailedSpecs } from './parse/failedSpecs.mjs'
import { parseFailedSpecFiles } from './parse/failedSpecFiles.mjs'
import { parseFailedDetail } from './parse/failedDetail.mjs'
import { normalizeSpecPath } from './specPath.mjs'

const unique = (items) => items.filter((x, i) => items.indexOf(x) === i)

const orderedTcIds = (files, details) =>
  unique([...files.failedTestCases, ...files.bySpec.flatMap((s) => s.tcIds), ...details.map((d) => d.tcId)])

const specOf = (tcId, detail, files, norm) => {
  if (detail?.spec) return { path: norm(detail.spec), line: detail.line }
  const entry = files.bySpec.find((s) => s.tcIds.includes(tcId))
  return entry ? { path: norm(entry.spec), line: entry.line } : { path: null, line: null }
}

// Prefer the `FAILED in chrome` line as the spec's source when it names the same spec.
const withFailedLine = (spec, failedSpecs, norm) => {
  const hit = spec.path ? failedSpecs.find((s) => norm(s.spec) === spec.path) : undefined
  return hit ? { ...spec, line: hit.line } : spec
}

/** @returns {{ tcs: { tcId, detail, spec: { path, line } }[], crashed: { spec, line }[], unexpanded: string[] }} */
export const failureInventory = (text, specRoot) => {
  const failedSpecs = parseFailedSpecs(text)
  const files = parseFailedSpecFiles(text)
  const details = parseFailedDetail(text)
  const known = [...failedSpecs.map((s) => s.spec), ...details.map((d) => d.spec).filter(Boolean)]
  const norm = (p) => normalizeSpecPath(p, specRoot, known)
  const tcs = orderedTcIds(files, details).map((tcId) => {
    const detail = details.find((d) => d.tcId === tcId) ?? null
    return { tcId, detail, spec: withFailedLine(specOf(tcId, detail, files, norm), failedSpecs, norm) }
  })
  const withTc = new Set(tcs.map((t) => t.spec.path).filter(Boolean))
  const crashed = failedSpecs
    .map((s) => ({ spec: norm(s.spec) ?? s.spec, line: s.line }))
    .filter((s) => !withTc.has(s.spec))
  return { tcs, crashed, unexpanded: files.unexpanded.map((u) => u.token), details }
}

const FRAME_LINE = /^\s+at\s/

const lastKnownLine = (detail) =>
  Math.max(
    detail.line,
    ...detail.attempts.flatMap((a) => [a.line, ...a.messages.map((m) => m.line + m.text.split('\n').length - 1)]),
    ...detail.frames.map((f) => f.consoleLine),
  )

/** 1-based inclusive line range of a TC's Failed Detail entry. */
export const entryRange = (detail, details, lines) => {
  const next = details.map((d) => d.line).filter((l) => l > detail.line).sort((a, b) => a - b)[0]
  const bound = next ? next - 1 : lines.length
  const extend = (last) => (last < bound && FRAME_LINE.test(lines[last] ?? '') ? extend(last + 1) : last)
  return { from: detail.line, to: Math.min(extend(lastKnownLine(detail)), bound) }
}
