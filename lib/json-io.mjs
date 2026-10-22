// lib/json-io.mjs
//
// Source-of-truth JSON + file writers for all skills in this repo. The atomic
// variants (writeJsonAtomic, writeFileAtomic, writeJsonAtomicSync,
// writeFileAtomicSync) guarantee that a crash, SIGKILL, ENOSPC, or power-loss
// mid-write never leaves a half-written target. The recipe:
//   1. mkdir -p dirname(target)
//   2. write payload to `${target}.${pid}.${nonce}.tmp` in the same directory
//      (NOT os.tmpdir() — cross-filesystem renames are NOT atomic on POSIX)
//   3. fsync the temp file so bytes are durable before the rename
//   4. rename(tmp, target) — atomic per POSIX rename(2) within one filesystem
//   5. try/finally best-effort unlink of the temp file if any step threw
//
// Parent-directory fsync is intentionally OFF — process-crash durability is the
// threat model, not OS-crash. See docs/2026-05-22-xf-stage-a-cleanup/items/002-spec.md
// (RD-6) for the trade-off.
//
// Sync variants exist for the gap-miner write path (sync top-to-bottom). Prefer
// async variants for new callers.

import { constants } from 'node:fs'
import {
  closeSync,
  fsyncSync,
  mkdirSync,
  openSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs'
import {
  access,
  link,
  mkdir,
  open,
  readFile,
  rename,
  unlink,
  writeFile,
} from 'node:fs/promises'
import { dirname } from 'node:path'

export function nowIso() {
  return new Date().toISOString()
}

export async function fileExists(path) {
  try {
    await access(path, constants.F_OK)
    return true
  } catch {
    return false
  }
}

/**
 * Pure: JSON.parse that says WHICH file failed and how.
 *
 * BCIN-8194's phase-7 resume halted 23 ms in with a naked
 * `SyntaxError: Unexpected end of JSON input` — no path, no code, no next
 * action, while every other halt in that run named a path. An `ENOENT` guard
 * (or a `fileExists` check) covers ABSENCE and nothing else: a file that is
 * present but EMPTY or TRUNCATED reaches JSON.parse and throws where the reader
 * is the last frame that still knows the filename.
 *
 * Same shape as qa-browser-test's assertScenarioResultShape (v0.15.66.0): name
 * the file, say what was expected and what was there, carry a code. Empty and
 * truncated are separated because they have different causes — a dispatch that
 * has not written yet, versus a write that was cut off.
 *
 * The thrown error EXTENDS SyntaxError rather than replacing it: callers
 * already classify parse failures with `instanceof SyntaxError` (see
 * xfReservoirCategorize's isParseError), and attribution must be added to that
 * error, not swapped for a different type.
 */
export const JSON_PARSE_CODE = 'JSON_PARSE_FAILED'

class JsonParseError extends SyntaxError {
  constructor(message, cause) {
    super(message, { cause })
    this.name = 'JsonParseError'
    this.code = JSON_PARSE_CODE
  }
}

export function parseJsonNamed(content, path) {
  // A Buffer or an undefined would reach `.trim()` and throw a naked TypeError —
  // the exact unattributable failure this function exists to remove, produced by
  // the function itself.
  const text = Buffer.isBuffer(content) ? content.toString('utf8') : content
  if (typeof text !== 'string') {
    throw new JsonParseError(
      `${path} could not be read as text: expected a string or Buffer, got ${typeof content}. `
      + 'This is a caller bug, not a bad file — pass the decoded contents.',
    )
  }
  // Sized only on the failure paths: every successful read would otherwise pay
  // an O(n) UTF-8 scan to build a sentence nothing throws.
  const bytes = () => Buffer.byteLength(text, 'utf8')
  if (text.trim() === '') {
    throw new JsonParseError(
      `${path} is empty (${bytes()} bytes) — expected a JSON document. `
      + 'A dispatched step may not have written it yet; re-run the step that produces it.',
    )
  }
  try {
    return JSON.parse(text)
  } catch (error) {
    throw new JsonParseError(
      `${path} is not parsable JSON (${bytes()} bytes): ${error.message}. `
      + 'A truncated write leaves this shape; delete the file and re-run the step that produces it.',
      error,
    )
  }
}

/**
 * The operator-facing sentence for a failed read — use this, not `code || message`.
 *
 * `error.code || error.message` is this repo's idiom and it is RIGHT for an fs
 * error: `ENOENT` and `EACCES` are the whole fact, and the message only repeats
 * them with a syscall and a path glued on. It is exactly wrong for a parse
 * failure, whose code is a class label and whose message is the entire finding.
 * Adding `.code` to that error therefore made two sites print LESS than before
 * — `run.json is unreadable (JSON_PARSE_FAILED)` in place of the path, the byte
 * count and empty-vs-truncated. This picks the informative half of each.
 */
export function describeReadFailure(error) {
  if (error?.code === JSON_PARSE_CODE) return error.message
  return error?.code || error?.message || 'unknown error'
}

/**
 * Pure: the word for what a JSON document parsed TO, for a reader that expected
 * an object and got something else.
 *
 * `typeof null === 'object'` and `typeof [] === 'object'`, so the bare typeof
 * reports both as the shape they are not — which is the whole reason a caller
 * rejecting them needs a sentence at all. Defined here rather than beside each
 * caller because two readers describing the same document differently is the
 * drift this module exists to prevent.
 */
export function describeJsonShape(value) {
  if (value === null) return 'null'
  return Array.isArray(value) ? 'an array' : typeof value
}

export async function readJson(path, fallback = null) {
  let content
  try {
    content = await readFile(path, 'utf8')
  } catch (error) {
    if (error.code === 'ENOENT') return fallback
    throw error
  }
  return parseJsonNamed(content, path)
}

/**
 * `{ value, failure }` — what readJson returned, or the ATTRIBUTED reason it
 * could not be read. Never throws.
 *
 * The replacement for `readJson(path, null).catch(() => null)`, which is a
 * legitimate intent (this file is optional, degrade) implemented in a way that
 * destroys the evidence: it throws away the path, the byte count and
 * empty-vs-truncated that parseJsonNamed just went to the trouble of
 * assembling, and it swallows EACCES and EISDIR too — so a permissions problem
 * renders as "no manifest" and sends the operator looking for a missing file
 * that is sitting right there.
 *
 * `failure` is null for a file that read fine AND for one that was absent.
 * Absence is not damage: `readJson`'s own ENOENT fallback is the answer there,
 * and a caller that treats "not written yet" as a fault reports every ordinary
 * run as broken.
 */
export async function readJsonOrFailure(path, fallback = null) {
  try {
    return { value: await readJson(path, fallback), failure: null }
  } catch (error) {
    return { value: fallback, failure: describeReadFailure(error) }
  }
}

export async function writeJson(path, value) {
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, `${JSON.stringify(value, null, 2)}\n`, 'utf8')
}

// Pure helper — exact byte sequence shared by JSON variants (async + sync).
// Two-space pretty-print + trailing newline, matching the historical writeJson
// shape so callers see no on-disk shape change.
function formatJson(value) {
  return `${JSON.stringify(value, null, 2)}\n`
}

function makeTempPath(target) {
  return `${target}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`
}

export async function writeJsonAtomic(path, value) {
  await writeFileAtomic(path, formatJson(value))
}

export async function writeFileAtomic(path, content, encoding = 'utf8', options = {}) {
  const dir = dirname(path)
  await mkdir(dir, { recursive: true })
  const tmp = makeTempPath(path)
  let tmpMayExist = false
  try {
    tmpMayExist = true
    // 'wx' = exclusive create. Fail fast on tmp-path collision; refuses to follow
    // pre-existing symlinks. Removes the silent-overwrite + symlink-attack surface
    // from the previous default 'w' flag.
    await writeFile(tmp, content, { encoding, flag: 'wx', ...(options.mode === undefined ? {} : { mode: options.mode }) })
    const fd = await open(tmp, 'r+')
    try {
      await fd.sync()
    } finally {
      await fd.close()
    }
    await rename(tmp, path)
    tmpMayExist = false
  } finally {
    if (tmpMayExist) {
      try { await unlink(tmp) } catch { /* best-effort; ENOENT and EPERM both swallowed */ }
    }
  }
}

// Crash-safe atomic CREATE that never replaces an existing target. Same
// write-temp-then-publish shape as writeFileAtomic, but the publish step is
// link(2) instead of rename(2):
//   1. mkdir -p dirname(target)
//   2. write payload to the same exclusive-create temp path as writeFileAtomic
//   3. fsync the temp file so bytes are durable before the publish
//   4. link(tmp, target) — POSIX link(2) FAILS with EEXIST when target
//      already exists; it never replaces it. rename(2) would silently
//      overwrite a pre-existing target, which defeats the whole point of
//      this function (callers use it specifically because they need a
//      guarantee that a concurrent/prior writer's bytes are never clobbered).
//      Do NOT swap this back to rename — that reintroduces the overwrite.
//   5. unlink the temp file (the link created a second name for the same
//      inode; the temp name itself is scratch and must not linger)
//   6. try/finally best-effort temp cleanup on any failure path
export async function writeFileAtomicExclusive(path, content, encoding = 'utf8') {
  const dir = dirname(path)
  await mkdir(dir, { recursive: true })
  const tmp = makeTempPath(path)
  let tmpMayExist = false
  try {
    tmpMayExist = true
    // 'wx' = exclusive create. Same rationale as writeFileAtomic above.
    await writeFile(tmp, content, { encoding, flag: 'wx' })
    const fd = await open(tmp, 'r+')
    try {
      await fd.sync()
    } finally {
      await fd.close()
    }
    try {
      await link(tmp, path)
    } catch (error) {
      if (error.code === 'EEXIST') {
        const collisionError = new Error(`writeFileAtomicExclusive: target already exists: ${path}`, { cause: error })
        collisionError.code = 'EEXIST'
        throw collisionError
      }
      throw error
    }
  } finally {
    if (tmpMayExist) {
      try { await unlink(tmp) } catch { /* best-effort; ENOENT and EPERM both swallowed */ }
    }
  }
}

export function writeJsonAtomicSync(path, value) {
  writeFileAtomicSync(path, formatJson(value))
}

// Sync variants exist for the gap-miner write path (sync top-to-bottom). Prefer
// async variants for new callers.
export function writeFileAtomicSync(path, content, encoding = 'utf8') {
  const dir = dirname(path)
  mkdirSync(dir, { recursive: true })
  const tmp = makeTempPath(path)
  let tmpMayExist = false
  try {
    tmpMayExist = true
    // 'wx' = exclusive create. Same rationale as the async variant above.
    writeFileSync(tmp, content, { encoding, flag: 'wx' })
    const fd = openSync(tmp, 'r+')
    try {
      fsyncSync(fd)
    } finally {
      closeSync(fd)
    }
    renameSync(tmp, path)
    tmpMayExist = false
  } finally {
    if (tmpMayExist) {
      try { unlinkSync(tmp) } catch { /* best-effort; ENOENT and EPERM both swallowed */ }
    }
  }
}
