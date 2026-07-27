// Run-ID formatting — PURE. No I/O, no clock, no randomness.
//
// A run id is `<started_at compact>-<run_key[0:8]>`, e.g. `20260724T084616Z-bd9fc994`.
//
// IMPORTANT: this string is a readable LABEL, not the uniqueness authority.
// It demonstrably collides: `output/qa-plan-orchestrator/BCED-4819` and
// `BCED-4819-pre-rerun-backup` carry the SAME run_key and the SAME started_at
// (likewise BCIN-8337 and BCIN-8337.legacy-20260712-r1), because
// runStateIO.loadState inherits both fields from an existing task.json. The
// authority is `mkdir(dir, { recursive: false })` in runRegistry.mjs, which
// fails with EEXIST and drives the `-r2` / `-r3` revision suffix minted here.

const TWO = 2
const FOUR = 4
const RUN_KEY_PREFIX_LENGTH = 8
const RUN_ID_RE = /^(\d{8}T\d{6}Z)-([a-z0-9]{1,8})(?:-r([2-9]\d*|1\d+))?$/

function pad(value, width) {
  return String(value).padStart(width, '0')
}

// '2026-07-24T08:46:16.281Z' -> '20260724T084616Z'. Any parseable ISO form is
// normalized to UTC first, so an offset-bearing timestamp cannot mint a
// different id than its UTC equivalent.
export function compactTimestamp(startedAt) {
  const parsed = new Date(String(startedAt ?? ''))
  if (Number.isNaN(parsed.getTime())) {
    throw new Error(`INVALID_RUN_ID_INPUT: started_at is not a parseable timestamp: ${JSON.stringify(startedAt)}`)
  }
  const date = `${pad(parsed.getUTCFullYear(), FOUR)}${pad(parsed.getUTCMonth() + 1, TWO)}${pad(parsed.getUTCDate(), TWO)}`
  const time = `${pad(parsed.getUTCHours(), TWO)}${pad(parsed.getUTCMinutes(), TWO)}${pad(parsed.getUTCSeconds(), TWO)}`
  return `${date}T${time}Z`
}

// Directory-name-safe prefix of the run key. Anything outside [a-z0-9] is
// dropped rather than escaped: the prefix is a label, and a path separator or
// a `*` reaching a mkdir path is a bug, not a naming style.
export function shortRunKey(runKey) {
  const sanitized = String(runKey ?? '').toLowerCase().replace(/[^a-z0-9]/g, '')
  if (!sanitized) {
    throw new Error(`INVALID_RUN_ID_INPUT: run_key has no directory-safe characters: ${JSON.stringify(runKey)}`)
  }
  return sanitized.slice(0, RUN_KEY_PREFIX_LENGTH)
}

export function formatRunId(startedAt, runKey) {
  return `${compactTimestamp(startedAt)}-${shortRunKey(runKey)}`
}

// Revision 1 is the bare id; later revisions carry `-r<n>`. Only mintRunDir
// should call this with n > 1, and only after an EEXIST.
export function withRevision(baseId, revision) {
  if (!Number.isInteger(revision) || revision < 1) {
    throw new Error(`INVALID_RUN_ID_INPUT: revision must be a positive integer, got ${JSON.stringify(revision)}`)
  }
  return revision === 1 ? baseId : `${baseId}-r${revision}`
}

// Returns null (never throws) for anything that is not a minted run id — legacy
// directory names flow through this on the migration path.
export function parseRunId(runId) {
  const match = RUN_ID_RE.exec(String(runId ?? ''))
  if (!match) return null
  const [, startedAtCompact, runKeyPrefix, revisionText] = match
  return {
    base: `${startedAtCompact}-${runKeyPrefix}`,
    startedAtCompact,
    runKeyPrefix,
    revision: revisionText ? Number(revisionText) : 1,
  }
}
