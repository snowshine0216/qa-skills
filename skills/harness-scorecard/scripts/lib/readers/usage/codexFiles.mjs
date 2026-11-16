// Codex rollout logs on disk (SPEC-stage-2-receipts §4.2, §8). I/O only.
// Logs live at <sessionsRoot>/<yyyy>/<mm>/<dd>/rollout-<timestamp>-<thread-id>.jsonl. The walk is
// exactly three folders deep and never follows a symlink. A rollout is found by its exact file name
// first (`rollout-<timestamp>-<id>.jsonl`, the timestamp in Codex's own format, so an id that is only
// the tail of another id never binds); failing that, by an exact `session_meta.id` match near the top
// of each file, stopping at the first match. Only `payload.id` is kept from that record. A child
// thread (same `session_id`, its own `id`) never stands in for a session: it covers one thread only.
import { createReadStream, readdirSync } from 'node:fs'
import { basename, join } from 'node:path'
import { createInterface } from 'node:readline'
import { isSafeSessionId } from './claudeFiles.mjs'

const DAY_DEPTH = 3
const HEAD_LINES = 5
const ROLLOUT = /^rollout-.+\.jsonl$/
const ROLLOUT_TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}$/
const PREFIX = 'rollout-'
const META_MARKER = '"type":"session_meta"'
const USAGE_MARKERS = Object.freeze([META_MARKER, '"type":"turn_context"', '"type":"token_count"'])

const entriesOf = (dir) => {
  try {
    return readdirSync(dir, { withFileTypes: true })
  } catch {
    return []
  }
}

// Dirent.isDirectory()/isFile() are false for symlinks, so links are never walked or read.
const rolloutFiles = (dir, depth) => {
  const entries = entriesOf(dir)
  if (depth === DAY_DEPTH) return entries.filter((e) => e.isFile() && ROLLOUT.test(e.name)).map((e) => join(dir, e.name)).sort()
  const subdirs = entries.filter((e) => e.isDirectory()).map((e) => e.name).sort()
  return subdirs.flatMap((name) => rolloutFiles(join(dir, name), depth + 1))
}

const streamLines = (path) => createInterface({ input: createReadStream(path, { encoding: 'utf8' }), crlfDelay: Infinity })

// The session_meta record's payload.id, or null; the rest of the record is dropped at once.
const parseMetaId = (line) => {
  try {
    const record = JSON.parse(line)
    const id = record?.type === 'session_meta' ? record.payload?.id : null
    return typeof id === 'string' ? id : null
  } catch {
    return null
  }
}

// The session_meta id among the first HEAD_LINES lines, or null. Stops reading early.
const headMetaId = async (path) => {
  const lines = streamLines(path)
  let seen = 0
  try {
    for await (const line of lines) {
      if (line.includes(META_MARKER)) return parseMetaId(line)
      seen += 1
      if (seen >= HEAD_LINES) return null
    }
    return null
  } finally {
    lines.close()
  }
}

// The first file whose session_meta id is sessionId; later files are never opened.
const metaMatch = async (files, sessionId) => {
  for (const path of files) {
    if ((await headMetaId(path)) === sessionId) return path
  }
  return null
}

// rollout-<timestamp>-<sessionId>.jsonl, exactly.
const isNamedFor = (path, sessionId) => {
  const name = basename(path)
  const suffix = `-${sessionId}.jsonl`
  if (!name.startsWith(PREFIX) || !name.endsWith(suffix)) return false
  return ROLLOUT_TIMESTAMP.test(name.slice(PREFIX.length, name.length - suffix.length))
}

export const findCodexLog = async (sessionsRoot, sessionId) => {
  if (!isSafeSessionId(sessionId)) return null
  const files = rolloutFiles(sessionsRoot, 0)
  return files.find((path) => isNamedFor(path, sessionId)) ?? metaMatch(files, sessionId)
}

// Streams the log line by line; only lines carrying one of the three usage markers are kept.
export const codexUsageLines = async (path) => {
  const kept = []
  for await (const line of streamLines(path)) {
    if (USAGE_MARKERS.some((m) => line.includes(m))) kept.push(line)
  }
  return kept
}
