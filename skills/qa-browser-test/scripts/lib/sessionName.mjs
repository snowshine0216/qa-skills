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

// Pure: the GC prefix for scratch objects: `qa-<run>-scratch-`. Used to scope
// GC so it can never touch lane sessions or the canonical object.
export function scratchPrefix(runDir) {
  return `${deriveSessionName(runDir)}-scratch-`
}

// Pure: derive a stable scratch object name `qa-<run>-scratch-<sid>-<gen>-<rand>`.
// scenarioId and rand are sanitized to shell-safe tokens (same collapse as deriveSessionName).
// gen must be a positive integer (mirrors deriveLaneSessionName's guard).
// rand is a parameter so this function stays pure + testable; GC matches by prefix.
export function deriveScratchObjectName(runDir, scenarioId, gen, rand) {
  if (!Number.isInteger(gen) || gen < 1) {
    throw new Error(`deriveScratchObjectName: generation must be a positive integer, got ${gen}`)
  }
  const sanitize = (s) => String(s).replace(/[^A-Za-z0-9_-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '')
  const safeSid = sanitize(scenarioId)
  const safeRand = sanitize(rand)
  // Guard parity with deriveSessionName: an all-symbol scenarioId/rand sanitizes to '' and would
  // yield a malformed `qa-<run>-scratch--<gen>-` name (double-dash) on which distinct inputs collide.
  if (!safeSid) throw new Error(`deriveScratchObjectName: scenarioId '${scenarioId}' has no name-safe characters`)
  if (!safeRand) throw new Error(`deriveScratchObjectName: rand '${rand}' has no name-safe characters`)
  return `${scratchPrefix(runDir)}${safeSid}-${gen}-${safeRand}`
}
