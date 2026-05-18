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
