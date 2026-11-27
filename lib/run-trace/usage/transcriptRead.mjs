// Claude Code transcript reader — the I/O boundary.
//
// Regular files only, never through a symlink, under a size cap, read via one descriptor so the
// file checked is the file read (same pattern as harness-scorecard's readCandidate). A refused
// file throws an Error whose `code` is TRANSCRIPT_SYMLINK, TRANSCRIPT_TOO_LARGE or
// TRANSCRIPT_NOT_REGULAR; callers record that code instead of a silent "no transcript".
// readTranscriptActivity parses usage entries, active intervals and api requests through the per-file cache
// (usageEntryCache.mjs); readTranscriptUsage is its usage alone.
import { closeSync, constants, fstatSync, lstatSync, openSync, readFileSync } from 'node:fs'
import { parseActiveIntervals } from './activeIntervals.mjs'
import { parseAssistantUsage } from './assistantUsage.mjs'
import { parseApiRequests } from './apiRequests.mjs'
import { loadActivity, saveActivity } from './usageEntryCache.mjs'

export const MAX_TRANSCRIPT_BYTES = 256 * 1024 * 1024
export const TRANSCRIPT_SKIP_CODES = Object.freeze(['TRANSCRIPT_SYMLINK', 'TRANSCRIPT_TOO_LARGE', 'TRANSCRIPT_NOT_REGULAR'])

const refused = (code) => Object.assign(new Error(code), { code })

// fn(fd, stat) runs with the transcript open; the descriptor is always closed.
const withTranscript = (path, maxBytes, fn) => {
  if (lstatSync(path).isSymbolicLink()) throw refused('TRANSCRIPT_SYMLINK')
  const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
  try {
    const stat = fstatSync(fd)
    if (!stat.isFile()) throw refused('TRANSCRIPT_NOT_REGULAR')
    if (stat.size > maxBytes) throw refused('TRANSCRIPT_TOO_LARGE')
    return fn(fd, stat)
  } finally {
    closeSync(fd)
  }
}

const linesOf = (fd) => readFileSync(fd, 'utf8').split('\n')

export const readTranscriptLines = (path, { maxBytes = MAX_TRANSCRIPT_BYTES } = {}) => withTranscript(path, maxBytes, linesOf)

const parseActivity = (lines) => ({ usage: parseAssistantUsage(lines), intervals: parseActiveIntervals(lines), requests: parseApiRequests(lines) })

// → { usage, intervals, requests }: assistantUsage.mjs entries, activeIntervals.mjs intervals and apiRequests.mjs requests. Cached per file when cacheDir is set.
export const readTranscriptActivity = (path, { cacheDir, maxBytes = MAX_TRANSCRIPT_BYTES } = {}) => withTranscript(path, maxBytes, (fd, stat) => {
  const key = { size: stat.size, mtimeMs: stat.mtimeMs }
  const hit = cacheDir ? loadActivity(cacheDir, path, key) : null
  if (hit) return hit
  const activity = parseActivity(linesOf(fd))
  if (cacheDir) saveActivity(cacheDir, path, key, activity)
  return activity
})

export const readTranscriptUsage = (path, options) => readTranscriptActivity(path, options).usage

// The skip code of a refused read, or null for any other failure (missing, unreadable).
export const transcriptSkipCode = (error) => (TRANSCRIPT_SKIP_CODES.includes(error?.code) ? error.code : null)
