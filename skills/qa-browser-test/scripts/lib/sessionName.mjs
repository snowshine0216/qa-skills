// Pure: derive a stable playwright-cli session name from a qa-browser-test run dir.
// Session names must be safe shell tokens — restrict to [A-Za-z0-9_-].

import { basename } from 'node:path'

export function deriveSessionName(runDir) {
  if (typeof runDir !== 'string' || runDir.length === 0) {
    throw new Error('deriveSessionName: runDir must be a non-empty string')
  }
  const trimmed = runDir.replace(/\/+$/, '')
  const raw = basename(trimmed)
  const safe = raw.replace(/[^A-Za-z0-9_-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '')
  if (!safe) {
    throw new Error(`deriveSessionName: basename of '${runDir}' has no session-safe characters`)
  }
  return `qa-${safe}`
}

export const DEFAULT_LANES = 4
export const MAX_LANES = 5

// Pure: a per-lane session name `qa-<run>-w<k>` built on top of deriveSessionName so the
// base token stays shell-safe. k is a 1-based lane index.
export function deriveLaneSessionName(runDir, k) {
  if (!Number.isInteger(k) || k < 1) {
    throw new Error(`deriveLaneSessionName: lane index must be a positive integer, got ${k}`)
  }
  return `${deriveSessionName(runDir)}-w${k}`
}

// Pure: the lane session names for a run, clamped to [1, MAX_LANES].
export function laneSessionNames(runDir, n = DEFAULT_LANES) {
  const count = Math.max(1, Math.min(MAX_LANES, Number.isFinite(n) ? Math.floor(n) : DEFAULT_LANES))
  return Array.from({ length: count }, (_, i) => deriveLaneSessionName(runDir, i + 1))
}
