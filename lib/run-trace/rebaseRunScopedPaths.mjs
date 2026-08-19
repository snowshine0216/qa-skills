// Pure: rewrite run-scoped path strings onto the directory the reader opened.
//
// A copied run keeps clone-absolute `io.path` values in trace.jsonl. The disk
// scan names the current run dir. Exact-path merge then reports every copied
// file as missing. Rebase in memory at the I/O boundary; never rewrite the
// oracle files. No fs, no clock, no env.
import { isAbsolute, join } from 'node:path'
import { parseRunId } from './runId.mjs'

function suffixAfterRunScope({ path, runId }) {
  const needle = `/runs/${runId}`
  const index = path.indexOf(needle)
  if (index === -1) return null
  const prefix = path.slice(0, index)
  if (/\s/.test(prefix)) return null
  if (prefix !== '' && !prefix.startsWith('/') && !prefix.startsWith('output')) return null
  const after = path.slice(index + needle.length)
  if (after !== '' && after !== '/' && !after.startsWith('/')) return null
  return after.startsWith('/') ? after.slice(1) : after
}

function discoverMintedRunId({ path, from = 0 }) {
  const marker = '/runs/'
  const index = path.indexOf(marker, from)
  if (index === -1) return null
  const start = index + marker.length
  const slash = path.indexOf('/', start)
  const candidate = slash === -1 ? path.slice(start) : path.slice(start, slash)
  if (parseRunId(candidate)) return candidate
  return discoverMintedRunId({ path, from: start })
}

function suffixAfterCurrentOrRecordedScope({ path, runId }) {
  const scoped = suffixAfterRunScope({ path, runId })
  if (scoped !== null) return scoped
  if (parseRunId(runId)) return null
  const recordedId = discoverMintedRunId({ path })
  if (!recordedId) return null
  return suffixAfterRunScope({ path, runId: recordedId })
}

function isUnsafeRelative(relative) {
  if (relative === '') return false
  if (isAbsolute(relative) || relative.startsWith('/')) return true
  if (/\s/.test(relative)) return true
  return relative.split(/[\\/]/).includes('..')
}

function isUnderRunDir({ path, runDir }) {
  return path === runDir || path.startsWith(`${runDir}/`)
}

export function rebaseRunScopedPath({ path, runDir, runId } = {}) {
  if (typeof path !== 'string') return path
  if (typeof runDir !== 'string' || typeof runId !== 'string' || runId === '') return path
  const relative = suffixAfterCurrentOrRecordedScope({ path, runId })
  if (relative === null || isUnsafeRelative(relative)) return path
  if (isUnderRunDir({ path, runDir })) return path
  return relative === '' ? runDir : join(runDir, relative)
}

export function rebaseRunScopedTree({ value, runDir, runId } = {}) {
  if (typeof value !== 'object' || value === null) {
    return rebaseRunScopedPath({ path: value, runDir, runId })
  }
  if (Array.isArray(value)) {
    return value.map((item) => rebaseRunScopedTree({ value: item, runDir, runId }))
  }
  return Object.fromEntries(Object.entries(value).map(([key, child]) => [
    key,
    rebaseRunScopedTree({ value: child, runDir, runId }),
  ]))
}
