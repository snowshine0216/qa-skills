// Debug logging for qa-browser-test pipeline.
//
// Pure functions handle formatting. I/O functions are no-ops when DEBUG_MODE is unset.
// All debug output goes to <RUN_DIR>/debug.md as structured markdown entries.

import { writeFile, appendFile } from 'node:fs/promises'
import { join } from 'node:path'

// Pure: check if debug mode is active
export function isDebugMode() {
  return process.env.DEBUG_MODE === 'true'
}

// Minimum password length required to use a value as a redaction needle.
// Below this, `.includes(pass)` false-positives against unrelated substrings
// (e.g. a 2-char test password "12" would blank every "12" in URLs/timestamps).
// This is best-effort redaction, not a security boundary.
const MIN_PASS_LENGTH = 4

// I/O: collect live QA_*_PASS env var values (post-envParser). Multiple passwords
// may be configured at once; we redact every one, including legacy names.
function collectPasswords() {
  const out = []
  for (const [k, v] of Object.entries(process.env)) {
    if (/^QA_[A-Z0-9_]+_PASS$/.test(k) && v) out.push(v)
  }
  return out
}

// Pure: redact each password (>= MIN_PASS_LENGTH) from `value` with `***`.
// Non-strings pass through unchanged.
export function redactPasswords(value, passwords) {
  if (typeof value !== 'string') return value
  const safe = passwords.filter(p => typeof p === 'string' && p.length >= MIN_PASS_LENGTH)
  if (safe.length === 0) return value
  return safe.reduce(
    (acc, pass) => (acc.includes(pass) ? acc.split(pass).join('***') : acc),
    value,
  )
}

function sanitizeValue(value) {
  return redactPasswords(value, collectPasswords())
}

// Pure: format data object as markdown key-value pairs
function formatData(data) {
  const entries = Object.entries(data)
  if (entries.length === 0) return '_no data_'
  return entries
    .map(([k, v]) => `- **${k}:** ${sanitizeValue(v)}`)
    .join('\n')
}

// Pure: format a structured debug entry
export function formatDebugEntry(timestamp, category, data) {
  return `### \`${category}\`
_${timestamp}_

${formatData(data)}

---
`
}

// Pure: format a problem/resolution entry
export function formatProblemEntry(timestamp, problem, resolution) {
  return `### Problem
_${timestamp}_

**Problem:** ${problem}

**Resolution:** ${resolution || '_none_'}

---
`
}

// I/O: initialize debug.md with header (no-op when debug off)
export async function debugInit(runDir, runId) {
  if (!isDebugMode()) return
  const header = `# Debug Log

**Run:** ${runId}
**Started:** ${new Date().toISOString()}

---
`
  await writeFile(join(runDir, 'debug.md'), header, 'utf8')
}

// I/O: append entry to debug.md (no-op when debug off)
export async function debugAppend(runDir, entry) {
  if (!isDebugMode()) return
  await appendFile(join(runDir, 'debug.md'), '\n' + entry, 'utf8')
}
