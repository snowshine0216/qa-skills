// Usage reading cache: cache/usage/<runtime>-<session-id>.json (SPEC-stage-2-receipts §4.2).
// Session logs get deleted, so a saved reading outlives its log. `pickReading` (pickReading.mjs) is
// the pure decision and `cachedReading` (cacheShape.mjs) the pure allowlist for a loaded file; the
// rest is I/O around them. `readSession` dispatches to the runtime's reader. A priced reading
// (pricedSession.mjs) replaces the raw one in the cache (`settlePriced`), so a session priced
// once keeps its total after Claude Code deletes the transcript.
import { isDeepStrictEqual } from 'node:util'
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { cachedReading } from './cacheShape.mjs'
import { readClaudeUsage, refusedClaudeUsage } from './claude.mjs'
import { costStateLines, isSafeSessionId, locateClaudeLog } from './claudeFiles.mjs'
import { readCodexUsage } from './codex.mjs'
import { codexUsageLines, findCodexLog } from './codexFiles.mjs'
import { pickReading } from './pickReading.mjs'
import { needsPricing } from './pricedSession.mjs'

export { pickReading }

const SAFE_RUNTIME = /^[a-z0-9-]+$/

// runtime → how to find its log, keep its usage lines, and turn them into a reading. find returns a
// path, null, or { refused: code } for a log it will not open (refused: the reading for that code).
const READERS = Object.freeze({
  claude: { find: locateClaudeLog, lines: costStateLines, read: readClaudeUsage, refused: refusedClaudeUsage },
  codex: { find: findCodexLog, lines: codexUsageLines, read: readCodexUsage },
})

export const hasReader = (runtime) => Object.hasOwn(READERS, runtime)

export const cacheFile = (cacheDir, runtime, sessionId) => {
  if (!SAFE_RUNTIME.test(String(runtime)) || !isSafeSessionId(sessionId)) {
    throw new Error(`unsafe usage cache key: ${runtime}/${sessionId}`)
  }
  return join(cacheDir, `${runtime}-${sessionId}.json`)
}

export const loadReading = (cacheDir, runtime, sessionId) => {
  try {
    return cachedReading(JSON.parse(readFileSync(cacheFile(cacheDir, runtime, sessionId), 'utf8')), { runtime, sessionId })
  } catch {
    return null
  }
}

export const saveReading = (cacheDir, reading) => {
  const file = cacheFile(cacheDir, reading.runtime, reading.sessionId)
  mkdirSync(cacheDir, { recursive: true })
  const temp = `${file}.${process.pid}.${Date.now()}.tmp`
  try {
    writeFileSync(temp, `${JSON.stringify(reading, null, 2)}\n`)
    renameSync(temp, file)
  } finally {
    rmSync(temp, { force: true })
  }
}

// readAt alone never justifies a rewrite.
const sameReading = (a, b) => Boolean(b) && isDeepStrictEqual({ ...a, readAt: null }, { ...b, readAt: null })

const freshReading = async (reader, { root, sessionId, readAt }) => {
  const path = await reader.find(root, sessionId)
  if (!path) return null
  if (typeof path === 'object') return reader.refused({ sessionId, reason: path.refused, readAt })
  return reader.read({ sessionId, lines: await reader.lines(path), readAt })
}

const sourceOf = (picked, cached) => {
  if (!picked) return 'none'
  return picked === cached ? 'cache' : 'log'
}

// A cached priced reading is left for settlePriced to replace: a fresh one still needing pricing is not saved over it.
const keepsPriced = (cached, reading) => cached?.status === 'priced' && needsPricing(reading)

// A fresh reading (or null) against the cached one; a fresh winner that differs from the cache is saved.
// → { reading, from: 'log' | 'cache' | 'none' } ('log' = the fresh source, whatever it is).
export const settleReading = ({ cacheDir, runtime, sessionId, fresh }) => {
  const cached = loadReading(cacheDir, runtime, sessionId)
  const reading = pickReading(cached, fresh)
  const from = sourceOf(reading, cached)
  if (from === 'log' && !sameReading(reading, cached) && !keepsPriced(cached, reading)) saveReading(cacheDir, reading)
  return { reading, from }
}

// After pricing (raw: the settled reading, final: pricedReading's result) → the reading to keep.
// A priced reading is saved. A reading that needed pricing but got no priced total (transcript
// deleted or unreadable) keeps the cached priced one.
const unpriced = (raw, final) => final.status === raw.status && needsPricing(raw)

export const settlePriced = ({ cacheDir, raw, final }) => {
  if (final.status !== 'priced' && !unpriced(raw, final)) return final
  const cached = loadReading(cacheDir, raw.runtime, raw.sessionId)
  if (final.status !== 'priced') return cached?.status === 'priced' ? cached : final
  if (!sameReading(final, cached)) saveReading(cacheDir, final)
  return final
}

// roots: { claude: <projects root>, codex: <sessions root> } → { reading, from: 'log' | 'cache' | 'none' }
export const readSession = async ({ runtime, roots, cacheDir, sessionId, readAt }) => {
  if (!hasReader(runtime)) return { reading: null, from: 'none' }
  const fresh = await freshReading(READERS[runtime], { root: roots?.[runtime], sessionId, readAt })
  return settleReading({ cacheDir, runtime, sessionId, fresh })
}

export const readClaudeSession = ({ projectsRoot, cacheDir, sessionId, readAt }) =>
  readSession({ runtime: 'claude', roots: { claude: projectsRoot }, cacheDir, sessionId, readAt })
