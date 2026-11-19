// Live spec-reporter lines → failed TCs, for specs that crash before the WDIO summary. Pure.
//   `[0-1] 👉👇 [TC] title` started · `👉❌` failed · `👉✅` passed · `👉🚫` skipped
//   `[0-1] <PREFIX>_FAILURE <TC> Error: …` the failure message (+ prefixed frames)
//   `[0-1] Error in "<suite> [TC] <title>"` (+ unprefixed message and frame lines)
// Each ❌ is one attempt; an `Error in` for the open TC with no ❌ before the next
// marker, spec event or crash also counts. A TC still open when its worker crashes
// (`FATAL ERROR:`) or exits (`RETRYING`/`FAILED in …`) gets a failed attempt naming
// that line. A TC is reported only when its last outcome is a failure: failed-then-
// passed TCs, and TCs left open by the next TC's start or the scope end, are not.
import { toLines, splitWorker } from './lines.mjs'
import { parseFrame } from './failedDetail.mjs'
import { attemptsOfWorker } from './liveAttempts.mjs'

const TC_ID = '[A-Za-z][A-Za-z0-9]*-?\\d+(?:_\\d+)?'
const MARK = new RegExp(`^👉(👇|❌|✅|🚫) \\[(${TC_ID})\\]\\s*(.*?)\\s*$`, 'u')
const FAILURE = new RegExp(`^\\S+_FAILURE (${TC_ID}) (.+?)\\s*$`)
const ERROR_IN = new RegExp(`^Error in ".*?\\[(${TC_ID})\\]`)
const BOUNDARY = /^(?:RUNNING|PASSED) in \S+ - /
const EXIT = /^(?:RETRYING|FAILED) in \S+ - /
const CRASH = /^FATAL ERROR:/
const FRAME = /^\s+at\s/
const MARK_KIND = Object.freeze({ '👇': 'start', '❌': 'fail', '✅': 'pass', '🚫': 'skip' })

/** Lines after `index` (0-based) while `accept` holds → `{ text, line }` (1-based). */
const followers = (lines, index, accept) => {
  const end = lines.findIndex((t, i) => i > index && !accept(t))
  return lines.slice(index + 1, end < 0 ? lines.length : end).map((text, k) => ({ text, line: index + k + 2 }))
}

const framesOf = (items) => items.map((f) => parseFrame(f.text, f.line)).filter(Boolean)
const lastLine = (line, items) => (items.length > 0 ? items.at(-1).line : line)

const failureEvent = (lines, index, worker, m) => {
  const follow = followers(lines, index, (t) => splitWorker(t).worker === worker && FRAME.test(splitWorker(t).text))
  const line = index + 1
  const follows = follow.map((f) => ({ ...f, text: splitWorker(f.text).text }))
  return { kind: 'failure', tcId: m[1], message: { text: m[2], line }, range: { from: line, to: lastLine(line, follow) }, frames: framesOf(follows) }
}

// Unprefixed follow-ups of `Error in`: message lines, then frames.
const errorInBody = (follow) => {
  const first = follow.findIndex((f) => FRAME.test(f.text))
  if (first < 0) return { text: follow, frames: [], used: follow }
  const after = follow.findIndex((f, i) => i > first && !FRAME.test(f.text))
  const frames = follow.slice(first, after < 0 ? follow.length : after)
  return { text: follow.slice(0, first), frames, used: follow.slice(0, first + frames.length) }
}

const errorInEvent = (lines, index, m) => {
  const body = errorInBody(followers(lines, index, (t) => splitWorker(t).worker === null && t.trim() !== ''))
  const line = index + 1
  const messages = body.text.length > 0 ? [{ text: body.text.map((t) => t.text.trim()).join('\n'), line: body.text[0].line }] : []
  return { kind: 'errorIn', tcId: m[1], messages, range: { from: line, to: lastLine(line, body.used) }, frames: framesOf(body.frames) }
}

const classify = (lines, index) => {
  const { worker, text } = splitWorker(lines[index])
  if (worker === null) return null
  const base = { worker, line: index + 1 }
  const mark = MARK.exec(text)
  if (mark) return { ...base, kind: MARK_KIND[mark[1]], tcId: mark[2], title: mark[3] }
  const failure = FAILURE.exec(text)
  if (failure) return { ...base, ...failureEvent(lines, index, worker, failure) }
  const errorIn = ERROR_IN.exec(text)
  if (errorIn) return { ...base, ...errorInEvent(lines, index, errorIn) }
  if (CRASH.test(text) || EXIT.test(text)) return { ...base, kind: 'crash', text: text.trim() }
  return BOUNDARY.test(text) ? { ...base, kind: 'boundary' } : null
}

const inScope = (scope) => (e) =>
  (!scope.worker || e.worker === scope.worker) && e.line >= (scope.from ?? 1) && e.line <= (scope.to ?? Infinity)

const workersOf = (events) => events.map((e) => e.worker).filter((w, i, all) => all.indexOf(w) === i)

/**
 * @param raw console text or lines
 * @param scope optional `{ worker, from, to }` (1-based inclusive console lines)
 * @returns {{ tcId, title, worker, line, attempts: { n, line, messages: { text, line }[], ranges: { from, to }[] }[], frames }[]}
 */
export const parseLiveMarkers = (raw, scope = {}) => {
  const lines = toLines(raw)
  const events = lines.map((_, i) => classify(lines, i)).filter(Boolean).filter(inScope(scope))
  return workersOf(events)
    .flatMap((worker) => attemptsOfWorker(worker, events.filter((e) => e.worker === worker)))
    .sort((a, b) => a.line - b.line)
}
