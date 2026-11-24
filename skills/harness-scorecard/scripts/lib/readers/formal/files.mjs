// I/O helpers for the formal reader: read-only, size-capped, never through a symlink (shared/files.mjs).
// A missing file is not an error; an unreadable or unparseable one becomes a quarantine entry.
import { existsSync, readdirSync } from 'node:fs'
import { readCandidate } from '../shared/files.mjs'

export const subdirs = (dir) => {
  try {
    return readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory() && !e.isSymbolicLink()).map((e) => e.name).sort()
  } catch {
    return []
  }
}

export const isDir = (path) => existsSync(path)

// → { text, hash } | { missing: true } | { quarantine }
export const readText = (abs, ref) => {
  try {
    return readCandidate(abs)
  } catch (error) {
    if (error.code === 'ENOENT') return { missing: true }
    return { quarantine: { ref, reason: /^CANDIDATE_/.test(error.message) ? error.message : 'UNREADABLE', detail: null } }
  }
}

// → { value, hash } | { missing: true } | { quarantine }
export const readJson = (abs, ref) => {
  const read = readText(abs, ref)
  if (read.text === undefined) return read
  try {
    return { value: JSON.parse(read.text), hash: read.hash }
  } catch (error) {
    return { quarantine: { ref, reason: 'JSON_UNPARSEABLE', detail: error.message.split('\n')[0] } }
  }
}

// One JSON value per line → { values, bad: [line numbers], hash } | { missing } | { quarantine }.
export const readJsonLines = (abs, ref) => {
  const read = readText(abs, ref)
  if (read.text === undefined) return read
  const parsed = read.text.split('\n').map((line, i) => ({ line: i + 1, text: line.trim() })).filter((l) => l.text).map((l) => {
    try {
      return { value: JSON.parse(l.text) }
    } catch {
      return { bad: l.line }
    }
  })
  return { values: parsed.filter((p) => 'value' in p).map((p) => p.value), bad: parsed.filter((p) => p.bad).map((p) => p.bad), hash: read.hash }
}

export const receiptOf = (sourceId, available, out, startedAt) => ({
  sourceId, startedAt, finishedAt: new Date().toISOString(),
  status: !available ? 'unavailable' : out.quarantine.length ? 'partial' : 'ok',
  itemsRead: out.itemsRead, itemsExpected: null, quarantined: out.quarantine, warnings: [], error: null,
})
