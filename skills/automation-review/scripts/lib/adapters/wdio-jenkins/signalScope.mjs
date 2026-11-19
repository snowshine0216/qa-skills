// The console lines a Case owns, for signal detection. Pure.
//   TC case: its Failed Detail entry, plus every live-reporter span of the TC on its
//     worker (`👉👇 [TC]` up to its ❌, the next start, or the worker's crash/exit line)
//     that did not end in ✅/🚫, with the unprefixed `Error in` body lines of that TC.
//   Job-level case: the whole console.
// Lines are returned as `{ text, line }`: worker prefix stripped, 1-based line number.
import { isJobLevelTcId } from '../../../../../../lib/qa-review/index.mjs'
import { entryRange } from './inventory.mjs'
import { parseFailedDetail } from './parse/failedDetail.mjs'
import { splitWorker, toLines } from './parse/lines.mjs'

const TC_ID = '[A-Za-z][A-Za-z0-9]*-?\\d+(?:_\\d+)?'
const MARK = new RegExp(`^👉(👇|❌|✅|🚫) \\[(${TC_ID})\\]`, 'u')
const ERROR_IN = new RegExp(`^Error in ".*?\\[(${TC_ID})\\]`)
const END = /^(?:FATAL ERROR:|RETRYING in \S+ - |FAILED in \S+ - )/

const close = (state, worker, to, outcome) => {
  const open = state.open[worker]
  if (!open) return state
  const span = { tcId: open.tcId, worker, from: open.from, to, outcome }
  return { open: { ...state.open, [worker]: null }, spans: [...state.spans, span] }
}

const step = (state, { worker, text }, i) => {
  if (worker === null) return state
  const line = i + 1
  const mark = MARK.exec(text)
  if (mark?.[1] === '👇') {
    const closed = close(state, worker, line - 1, 'dangling')
    return { ...closed, open: { ...closed.open, [worker]: { tcId: mark[2], from: line } } }
  }
  if (mark && state.open[worker]?.tcId === mark[2]) return close(state, worker, line, mark[1] === '❌' ? 'failed' : 'passed')
  return END.test(text) ? close(state, worker, line, 'crashed') : state
}

/** Live-reporter spans of every TC, in console order. */
export const liveSpans = (split) => {
  const end = split.reduce(step, { open: {}, spans: [] })
  return Object.keys(end.open).reduce((s, w) => close(s, w, split.length, 'dangling'), end).spans
}

/** Parse one console once; reuse the index for every Case of that console. */
export const indexConsole = (text) => {
  const lines = toLines(text)
  return { lines, split: lines.map(splitWorker), details: parseFailedDetail(lines), spans: liveSpans(lines.map(splitWorker)) }
}

const detailLines = (kase, index) => {
  const detail = index.details.find((d) => d.tcId === kase.tcId)
  if (!detail) return []
  const { from, to } = entryRange(detail, index.details, index.lines)
  return index.split.slice(from - 1, to).map(({ text }, k) => ({ text, line: from + k }))
}

// Same-worker lines of the span, plus the unprefixed body that follows this TC's `Error in`.
const spanLines = (index, span) =>
  index.split.slice(span.from - 1, span.to).reduce(
    (acc, { worker, text }, k) => {
      const line = span.from + k
      if (worker === span.worker) {
        const errorIn = ERROR_IN.exec(text)?.[1] === span.tcId
        return { body: errorIn, out: [...acc.out, { text, line }] }
      }
      const inBody = acc.body && worker === null && text.trim() !== ''
      return { body: inBody, out: inBody ? [...acc.out, { text, line }] : acc.out }
    },
    { body: false, out: [] },
  ).out

const ownSpans = (kase, index) => index.spans.filter((s) => s.tcId === kase.tcId && s.outcome !== 'passed')

/** True when a live span of this TC ended in ✅/🚫 (a pass occurred). */
export const passedLive = (kase, index) => index.spans.some((s) => s.tcId === kase.tcId && s.outcome === 'passed')

const wholeConsole = (index) => index.split.map(({ text }, i) => ({ text, line: i + 1 }))

/** The `{ text, line }` lines this Case owns, in console order, each line once. */
export const caseLines = (kase, index) => {
  if (isJobLevelTcId(kase.tcId, kase.job)) return wholeConsole(index)
  const live = ownSpans(kase, index).flatMap((span) => spanLines(index, span))
  const all = [...detailLines(kase, index), ...live].toSorted((a, b) => a.line - b.line)
  return all.filter((l, i) => i === 0 || all[i - 1].line !== l.line)
}
