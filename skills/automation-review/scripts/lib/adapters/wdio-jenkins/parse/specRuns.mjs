// Which specs ran in a build, and the suite's test-case summary (T16 clearance: "seeing a pass"). Pure.
// The WDIO spec reporter prints `RUNNING|RETRYING|PASSED|FAILED in <browser> - file:///specs/<path>`
// per spec; the last status per spec wins. A spec only named by `[selectTC.ts]: Resolve xml to …`
// was selected, not run, and does not count. `Run <n> test cases, <p> passed, <f> failed` is the
// suite's own summary: printed only when the run finished.
import { matchLines, stripWorker, toLines } from './lines.mjs'

const REPORTER = /^(RUNNING|RETRYING|PASSED|FAILED) in \S+ - file:\/\/\/(\S+?)(?:\s+\(\d+ retr(?:y|ies)\))?\s*$/
const SUMMARY = /^Run (\d+) test cases, (\d+) passed, (\d+) failed\b/

const byPath = (a, b) => (a.spec < b.spec ? -1 : a.spec > b.spec ? 1 : 0)

const lastPerSpec = (entries) => [...entries.reduce((m, e) => new Map([...m, [e.spec, e]]), new Map()).values()].toSorted(byPath)

const summaryOf = (lines) => {
  const found = matchLines(lines, SUMMARY, (m, line) => ({ total: Number(m[1]), passed: Number(m[2]), failed: Number(m[3]), line }))
  return found.at(-1) ?? null
}

/** @returns {{ specs: { spec, status, line }[], summary: { total, passed, failed, line } | null }} */
export const parseSpecRuns = (raw) => {
  const lines = toLines(raw).map(stripWorker)
  const entries = matchLines(lines, REPORTER, (m, line) => ({ spec: m[2], status: m[1], line }))
  return { specs: lastPerSpec(entries), summary: summaryOf(lines) }
}
