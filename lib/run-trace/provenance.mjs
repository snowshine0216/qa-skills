// Run provenance — PURE. Builds the fields stamped into run.json at phase0 and
// again at phase7.
//
// Why BOTH ends: VERSION is a range, not a point. The root VERSION file bumps
// several times a day and non-monotonically — 2026-07-24 alone went
// 0.15.49 -> 0.15.51 -> 0.15.49 -> 0.15.52.0 as parallel worktree branches
// merged out of order — and BCIN-8194's run spanned 08:46 to 13:23 that day,
// straddling three of those bumps. One stamp would name a version the run only
// partly ran under; two stamps plus a `version_drifted` tag says so honestly.
//
// Nothing here guesses. An unreadable VERSION or git sha is recorded as null,
// and drift can only be CLAIMED when both ends are actually known.

// Moves on BREAKING changes only; additive fields do not bump it. The rule,
// and what counts as breaking, is stated once in report.mjs beside
// REPORT_SCHEMA_VERSION.
export const PROVENANCE_SCHEMA_VERSION = 1

function orNull(value) {
  const text = String(value ?? '').trim()
  return text || null
}

function normalizeFlags(flags) {
  return Array.isArray(flags) ? [...new Set(flags.map(String))].sort() : []
}

export function buildStartProvenance({ version, gitSha, flags } = {}) {
  return {
    provenance_schema_version: PROVENANCE_SCHEMA_VERSION,
    version_at_start: orNull(version),
    git_sha: orNull(gitSha),
    flags: normalizeFlags(flags),
  }
}

// Comparison is on the FULL dotted string. VERSION is `0.15.52.1`, so the major
// component is always 0 and comparing majors would call every pair identical.
export function versionDrifted(versionAtStart, versionAtFinalize) {
  const start = orNull(versionAtStart)
  const finalize = orNull(versionAtFinalize)
  if (!start || !finalize) return false
  return start !== finalize
}

export function buildFinalizeProvenance({ versionAtStart, version } = {}) {
  const versionAtFinalize = orNull(version)
  return {
    version_at_finalize: versionAtFinalize,
    version_drifted: versionDrifted(versionAtStart, versionAtFinalize),
  }
}
