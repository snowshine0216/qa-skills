// A Claude Code session resumed into a new session id (a fork) — PURE (lines in, lines out).
//
// The fork's log starts with a copy of the source session's history: the same message ids and usage,
// each copied assistant line tagged requestSessionId = the source session. Reading the fork as a whole
// prices that history a second time, once in each session. withoutForkedPrefix drops every line up to
// the last copied one (keeping any own assistant line), so the fork holds only what it spent itself.

const parseLine = (line) => {
  try {
    return JSON.parse(line)
  } catch {
    return null
  }
}

const sourceOf = (record, sessionId) => {
  const source = record?.type === 'assistant' ? record.requestSessionId : null
  return typeof source === 'string' && source !== '' && source !== sessionId ? source : null
}

/** lines, the log's own session id → the other session ids its copied lines came from, in first-seen order. */
export const forkSourcesOf = (lines, sessionId) => [...new Set(lines.map((l) => sourceOf(parseLine(l), sessionId)).filter(Boolean))]

const isOwnAssistant = (record, sessionId) => record?.type === 'assistant' && sourceOf(record, sessionId) === null

/** lines, the log's own session id → the lines after the copied prefix; every own assistant line is kept. */
export const withoutForkedPrefix = (lines, sessionId) => {
  const records = lines.map(parseLine)
  const last = records.findLastIndex((r) => sourceOf(r, sessionId) !== null)
  if (last === -1) return lines
  return lines.filter((_, i) => i > last || isOwnAssistant(records[i], sessionId))
}
