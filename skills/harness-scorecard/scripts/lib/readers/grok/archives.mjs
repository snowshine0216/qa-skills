// Safe archive extraction for ~/Work/qa-runs tarballs (SPEC-grok-pipeline-reader "Archives").
// Defense in depth: (1) validate the listing BEFORE writing anything: no absolute paths, no `..`,
// only regular files and folders, total size under a cap; (2) extract with execFile (no shell)
// into a fresh extracted/<sha256>/ folder; (3) re-walk the result with lstat and refuse symlinks.
import { createHash } from 'node:crypto'
import { closeSync, copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, openSync, readdirSync, readSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'

const DEFAULT_MAX_BYTES = 2 * 1024 ** 3
const DEFAULT_MAX_ENTRIES = 10000
const COMPLETE_MARKER = '.complete'
const BSD_LINE = /^([-dlhcbps])[rwxsStT-]{9}[@+.]?\s+\d+\s+\S+\s+\S+\s+(\d+)\s+/
const GNU_LINE = /^([-dlhcbps])[rwxsStT-]{9}\s+\S+\/\S+\s+(\d+)\s+/
const ALLOWED_TYPES = new Set(['-', 'd'])

export const parseListingLine = (line) => {
  const match = String(line).match(BSD_LINE) ?? String(line).match(GNU_LINE)
  if (!match) return null
  return { type: / link to /.test(line) ? 'h' : match[1], size: Number(match[2]) }
}

const entryReasons = (name, entry) => [
  name.startsWith('/') ? `ABSOLUTE_PATH:${name}` : null,
  name.split('/').includes('..') ? `PARENT_SEGMENT:${name}` : null,
  entry === null ? `UNPARSEABLE_LISTING:${name}` : null,
  entry && !ALLOWED_TYPES.has(entry.type) ? `FORBIDDEN_TYPE:${entry.type}:${name}` : null,
].filter(Boolean)

export const validateEntries = (names, entries, { maxBytes = DEFAULT_MAX_BYTES, maxEntries = DEFAULT_MAX_ENTRIES } = {}) => {
  if (names.length !== entries.length) return { ok: false, reasons: [`LISTING_MISMATCH:${names.length}!=${entries.length}`] }
  if (names.length > maxEntries) return { ok: false, reasons: [`TOO_MANY_ENTRIES:${names.length}>${maxEntries}`] }
  const total = entries.reduce((sum, e) => sum + (e?.size ?? 0), 0)
  const reasons = [...names.flatMap((name, i) => entryReasons(name, entries[i])), ...(total > maxBytes ? [`TOO_LARGE:${total}>${maxBytes}`] : [])]
  return { ok: reasons.length === 0, reasons }
}

// ── I/O ───────────────────────────────────────────────────────────────────────
export const sha256File = (path) => {
  const hash = createHash('sha256')
  const fd = openSync(path, 'r')
  const buffer = Buffer.alloc(1024 * 1024)
  try {
    for (let n = readSync(fd, buffer); n > 0; n = readSync(fd, buffer)) hash.update(buffer.subarray(0, n))
  } finally {
    closeSync(fd)
  }
  return hash.digest('hex')
}

const lines = (text) => text.split('\n').filter((l) => l.trim() !== '')
// Bounded: a listing or an extraction of a ≤2 GB archive never needs more than 10 minutes.
const TAR_TIMEOUT_MS = 10 * 60 * 1000
const tar = (args) => execFileSync('tar', args, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: TAR_TIMEOUT_MS })

// Every entry under dir: symlinks found and the real total size (lstat, never following links).
const walkExtracted = (dir) =>
  readdirSync(dir).reduce((acc, name) => {
    const path = join(dir, name)
    const stat = lstatSync(path)
    if (stat.isSymbolicLink()) return { ...acc, links: [...acc.links, path] }
    if (!stat.isDirectory()) return { ...acc, bytes: acc.bytes + stat.size }
    const inner = walkExtracted(path)
    return { links: [...acc.links, ...inner.links], bytes: acc.bytes + inner.bytes }
  }, { links: [], bytes: 0 })

const extractInto = (archive, target, maxBytes) => {
  rmSync(target, { recursive: true, force: true })
  mkdirSync(target, { recursive: true })
  tar(['-xzf', archive, '-C', target, '--no-same-owner'])
  const { links, bytes } = walkExtracted(target)
  const reasons = [...(links.length ? [`SYMLINK_AFTER_EXTRACT:${links[0]}`] : []), ...(bytes > maxBytes ? [`TOO_LARGE_AFTER_EXTRACT:${bytes}>${maxBytes}`] : [])]
  if (reasons.length) {
    rmSync(target, { recursive: true, force: true })
    return reasons
  }
  writeFileSync(join(target, COMPLETE_MARKER), 'ok')
  return []
}

// Hash, list and extract ONE private copy, so the file cannot change between the checks.
const withPrivateCopy = (archive, fn) => {
  const dir = mkdtempSync(join(tmpdir(), 'hs-archive-copy-'))
  const copy = join(dir, 'archive.tgz')
  try {
    copyFileSync(archive, copy)
    return fn(copy)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

export const extractArchive = (archive, { root, maxBytes = DEFAULT_MAX_BYTES, maxEntries = DEFAULT_MAX_ENTRIES }) => {
  try {
    return withPrivateCopy(archive, (copy) => {
      const sha = sha256File(copy)
      const target = join(root, sha)
      if (existsSync(join(target, COMPLETE_MARKER))) return { ok: true, reused: true, dir: target, sha }
      // --numeric-owner: a crafted owner or group name cannot shift the size column.
      const check = validateEntries(lines(tar(['-tzf', copy])), lines(tar(['--numeric-owner', '-tvzf', copy])).map(parseListingLine), { maxBytes, maxEntries })
      if (!check.ok) return { ok: false, reasons: check.reasons, sha }
      const reasons = extractInto(copy, target, maxBytes)
      return reasons.length ? { ok: false, reasons, sha } : { ok: true, reused: false, dir: target, sha }
    })
  } catch (error) {
    return { ok: false, reasons: [`TAR_FAILED:${String(error.message).split('\n')[0]}`] }
  }
}
