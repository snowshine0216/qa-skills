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

// Pure: sanitize values that match any QA_<ROLE>_<SLOT>_PASS env var (post-envParser).
// Multiple passwords may be live at once; redact every one.
function collectPasswords() {
  const out = []
  for (const [k, v] of Object.entries(process.env)) {
    if (/^QA_(LIBRARY|WEBSTATION|BI)_[A-Z0-9_]+_PASS$/.test(k) && v) out.push(v)
  }
  return out
}
function sanitizeValue(value) {
  if (typeof value !== 'string') return value
  const passwords = collectPasswords()
  if (passwords.length === 0) return value
  let sanitized = value
  for (const pass of passwords) {
    if (sanitized.includes(pass)) sanitized = sanitized.split(pass).join('***')
  }
  return sanitized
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
