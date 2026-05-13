// lib/strategy-test/topicGrowth.mjs
//
// Topic-growth auto-promotion is intentionally disabled.
//
// Previously the consolidator would, when a `<topic>.md` grew past a line
// threshold, MOVE the entire file's content into a new `<topic>/README.md`
// and delete the original. That caused destructive structural rewrites of
// existing authoritative articles — readers expect `<topic>.md` to be the
// single source of truth.
//
// Contract now: `<topic>.md` is canonical regardless of size. If a topic
// genuinely needs to split into sub-topics, that is an editorial decision
// made by humans (create `<topic>/<subtopic>.md` files and update links),
// not something finalize does on its own.
//
// The utility functions remain exported because callers may still want
// `countLines` for run-report telemetry, and `shouldPromoteToFolder` now
// always returns `false` so the consolidator can call it unconditionally
// without special-casing.

export function countLines(text) {
  if (!text) return 0
  const normalized = text.replace(/\r\n/g, '\n')
  const lines = normalized.split('\n')
  if (lines.length && lines[lines.length - 1] === '') lines.pop()
  return lines.length
}

export function shouldPromoteToFolder() {
  return false
}

export function planTopicGrowth({ fragment }) {
  const err = new Error('topic-growth auto-promotion is disabled')
  err.code = 'TOPIC_GROWTH_DISABLED'
  err.fragment = fragment
  throw err
}
