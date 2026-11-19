// `------ Failed Detail ------` block → per TC: title, spec, attempts with messages, stack frames.
// Pure. Frames keep only paths under tests/wdio/ (spec lines and page objects), repo-relative.
import { toLines, splitAt } from './lines.mjs'

const DETAIL_START = /^-+\s*Failed Detail\s*-+\s*$/
const SPEC_HEADER = /^(specs\/\S+?)\((\d+) failed\)\s*$/
const TC_HEADER = /^ {2}\[([^\]]+)\]\s+(.*?):\s*$/
const RUN = /^\s+✗ run_(\d+)\s*$/
const FAILED = /^\s+- Failed:\s?(.*?)\s*$/
const FRAME = /^\s+at\s/
const NOISE = /^\s+error properties:|^\s*$/
const FRAME_PAREN = /^\s+at\s+(?:async\s+)?(.+?)\s+\((?:file:\/\/)?\/[^()]*?\/(tests\/wdio\/[^():]+):(\d+):(\d+)\)\s*$/
const FRAME_BARE = /^\s+at\s+(?:async\s+)?(?:file:\/\/)?\/\S*?\/(tests\/wdio\/[^\s:]+):(\d+):(\d+)\s*$/

/** A stack frame under tests/wdio/ → `{ path, line, col, fn, consoleLine }`, else null. */
export const parseFrame = (text, consoleLine) => {
  const p = FRAME_PAREN.exec(text)
  if (p) return { path: p[2], line: Number(p[3]), col: Number(p[4]), fn: p[1], consoleLine }
  const b = FRAME_BARE.exec(text)
  return b ? { path: b[1], line: Number(b[2]), col: Number(b[3]), fn: null, consoleLine } : null
}

const classify = (text, line) => {
  const spec = SPEC_HEADER.exec(text)
  if (spec) return { kind: 'spec', spec: spec[1], line }
  const tc = TC_HEADER.exec(text)
  if (tc) return { kind: 'tc', tcId: tc[1], title: tc[2], line }
  const run = RUN.exec(text)
  if (run) return { kind: 'run', n: Number(run[1]), line }
  const failed = FAILED.exec(text)
  if (failed) return { kind: 'msg', text: failed[1], line }
  if (FRAME.test(text)) return { kind: 'frame', frame: parseFrame(text, line), line }
  return { kind: 'cont', text: text.trim(), line }
}

const blockLines = (lines) => {
  const start = lines.findIndex((t) => DETAIL_START.test(t))
  if (start < 0) return []
  const body = lines.slice(start + 1).map((text, k) => ({ text, line: start + k + 2 }))
  const end = body.findIndex(({ text }) => /^\S/.test(text) && !SPEC_HEADER.test(text))
  return end < 0 ? body : body.slice(0, end)
}

const toMessage = ([first, ...rest]) => ({
  text: [first.text, ...rest.map((c) => c.text)].join('\n'),
  line: first.line,
})

const toAttempt = (n, line, events) => ({
  n,
  line,
  messages: splitAt(events.filter((e) => e.kind === 'msg' || e.kind === 'cont'), (e) => e.kind === 'msg').map(toMessage),
})

const attemptsOf = (tc, body) =>
  body.some((e) => e.kind === 'run')
    ? splitAt(body, (e) => e.kind === 'run').map(([run, ...rest]) => toAttempt(run.n, run.line, rest))
    : [toAttempt(1, tc.line, body)]

const frameKey = (f) => `${f.path}:${f.line}:${f.col}:${f.fn}`

const uniqueFrames = (body) => {
  const frames = body.filter((e) => e.kind === 'frame' && e.frame).map((e) => e.frame)
  return frames.filter((f, i) => frames.findIndex((g) => frameKey(g) === frameKey(f)) === i)
}

const toCase = (spec) => ([tc, ...body]) => ({
  tcId: tc.tcId,
  title: tc.title,
  spec,
  line: tc.line,
  attempts: attemptsOf(tc, body),
  frames: uniqueFrames(body),
})

const casesOfSpec = ([header, ...rest]) => splitAt(rest, (e) => e.kind === 'tc').map(toCase(header.spec))

/** @returns {{ tcId, title, spec, line, attempts: { n, line, messages: { text, line }[] }[], frames }[]} */
export const parseFailedDetail = (raw) => {
  const events = blockLines(toLines(raw))
    .filter(({ text }) => !NOISE.test(text))
    .map(({ text, line }) => classify(text, line))
  return splitAt([{ kind: 'spec', spec: null }, ...events], (e) => e.kind === 'spec').flatMap(casesOfSpec)
}
