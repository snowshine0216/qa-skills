// I/O helpers for the formal reader: read-only, size-capped, never through a symlink (shared/files.mjs).
// A missing file is not an error; an unreadable or unparseable one becomes a quarantine entry.
import { existsSync, readdirSync, realpathSync } from 'node:fs'
import { isAbsolute, relative, resolve } from 'node:path'
import { readCandidate } from '../shared/files.mjs'

export const subdirs = (dir) => {
  try {
    return readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory() && !e.isSymbolicLink()).map((e) => e.name).sort()
  } catch {
    return []
  }
}

// The regular files of a folder with the given extension, sorted; never a symlink, [] when unreadable.
export const filesIn = (dir, ext) => {
  try {
    return readdirSync(dir, { withFileTypes: true }).filter((e) => e.isFile() && e.name.endsWith(ext)).map((e) => e.name).sort()
  } catch {
    return []
  }
}

export const isDir = (path) => existsSync(path)

export const realOrSelf = (path) => {
  try {
    return realpathSync(path)
  } catch {
    return resolve(path)
  }
}

// A plan subfolder (formal/, model/) resolved through any symlink: { dir } inside rootReal (the real output root),
// { missing } when absent, or { quarantine } when it resolves outside the output root. Never read through.
export const subdirInside = (dir, rootReal, ref) => {
  if (!existsSync(dir)) return { missing: true }
  const real = realOrSelf(dir)
  const rel = relative(rootReal, real)
  if (rel === '' || (!rel.startsWith('..') && !isAbsolute(rel))) return { dir: real }
  return { quarantine: { ref, reason: 'FORMAL_DIR_OUTSIDE_OUTPUT', detail: null } }
}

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

// One JSON value per line → { values, lines: [{ line, value } | { line }], hash } | { missing } | { quarantine }.
// A line with no `value` did not parse; blank lines are skipped but keep the numbering.
export const readJsonLines = (abs, ref) => {
  const read = readText(abs, ref)
  if (read.text === undefined) return read
  const lines = read.text.split('\n').map((line, i) => ({ line: i + 1, text: line.trim() })).filter((l) => l.text).map((l) => {
    try {
      return { line: l.line, value: JSON.parse(l.text) }
    } catch {
      return { line: l.line }
    }
  })
  return { values: lines.filter((l) => 'value' in l).map((l) => l.value), lines, hash: read.hash }
}

export const receiptOf = (sourceId, available, out, startedAt) => ({
  sourceId, startedAt, finishedAt: new Date().toISOString(),
  status: !available ? 'unavailable' : out.quarantine.length ? 'partial' : 'ok',
  itemsRead: out.itemsRead, itemsExpected: null, quarantined: out.quarantine, warnings: [], error: null,
})
