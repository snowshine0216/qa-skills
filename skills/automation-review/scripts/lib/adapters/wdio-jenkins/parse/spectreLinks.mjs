// Spectre sentences → screenshot links per failed TC. Pure.
//   Screenshot "<name>" doesn't match the baseline. Visit <spectre>/…/runs/<run>#test_<test> for details.
// Variants seen in real consoles: escaped quotes (`\"`), no "for details", a `[Screenshot]`
// prefix. A URL cut before the test id (truncated summaries) is not a link.
// The TC is the enclosing Failed Detail entry; for a crashed spec (no Failed Detail entry),
// the live-reporter entry (`Error in "… [TC] …"` / `<PREFIX>_FAILURE TC …` lines).
import { parseFailedDetail } from './failedDetail.mjs'
import { parseLiveMarkers } from './liveMarkers.mjs'

const SENTENCE = /Screenshot \\?"(.+?)\\?" doesn't match the baseline\.? Visit (https?:\/\/[^\s"'<>#]+\/runs\/(\d+))#test_(\d+)(?![\w])/g

/** Every Spectre sentence on one line → `{ name, url, runUrl, runId, testId }`. */
export const matchSpectre = (text) =>
  [...String(text).matchAll(SENTENCE)].map((m) => ({
    name: m[1],
    url: `${m[2]}#test_${m[4]}`,
    runUrl: m[2],
    runId: Number(m[3]),
    testId: Number(m[4]),
  }))

// A message may span lines (continuations); line = message line + offset.
const linksOfMessage = (tcId, attempt) => (message) =>
  message.text.split('\n').flatMap((text, k) =>
    matchSpectre(text).map((hit) => ({ tcId, attempt, ...hit, line: message.line + k })))

const linksOfEntry = (entry) =>
  entry.attempts.flatMap((a) => a.messages.flatMap(linksOfMessage(entry.tcId, a.n)))

/**
 * @returns {{ tcId, attempt, name, url, runUrl, runId, testId, line }[]} in console order per source
 */
export const parseSpectreLinks = (raw) => {
  const text = String(raw ?? '')
  if (!text.includes("doesn't match the baseline")) return []
  const details = parseFailedDetail(text)
  const inDetail = new Set(details.map((d) => d.tcId))
  const live = parseLiveMarkers(text).filter((e) => !inDetail.has(e.tcId))
  return [...details.flatMap(linksOfEntry), ...live.flatMap(linksOfEntry)]
}

const isLater = (a, b) => a.attempt > b.attempt || (a.attempt === b.attempt && a.line > b.line)

/** tcId → one link per screenshot name (the last attempt's), in first-seen name order. */
export const latestShots = (links) =>
  links.reduce((acc, link) => {
    const shots = acc.get(link.tcId) ?? []
    const i = shots.findIndex((s) => s.name === link.name)
    if (i < 0) return new Map(acc).set(link.tcId, [...shots, link])
    if (!isLater(link, shots[i])) return acc
    return new Map(acc).set(link.tcId, shots.with(i, link))
  }, new Map())
