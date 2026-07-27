// Content digests + the provenance fingerprint — PURE.
//
// Hashing routes through lib/canonical-json.mjs so a trace digest of an artifact
// is the same number every other store in this repo would compute for it.
//
// The fingerprint answers exactly ONE question: were these two runs produced by
// the same generator? It is not an identity (that is the run id) and not a
// quality signal. Plan blind spot 4: no run before S0 recorded VERSION, git SHA
// or flags, and git cannot reconstruct them — the root VERSION file bumps
// several times a day and NON-MONOTONICALLY as parallel worktree branches merge
// out of order (2026-07-24 alone: 0.15.49 -> 0.15.51 -> 0.15.49 -> 0.15.52.0).
// So an unknown input yields UNKNOWN_FINGERPRINT rather than a plausible-looking
// hex string that would quietly place an unstamped run in a real cohort.
import { canonicalLeanJson, sha256Bytes } from '../canonical-json.mjs'

// 48 bits. This labels cohorts on a dashboard; it defends against nothing.
const FINGERPRINT_LENGTH = 12

/**
 * The sentinel every pre-S0 run fingerprints to. They are all equal to each
 * other — which is true, they share the property of being unstamped — and
 * distinguishable from any stamped run, which is the point.
 */
export const UNKNOWN_FINGERPRINT = 'unknown'

/** Pure: hex SHA-256 over the UTF-8 bytes. A null-ish input hashes as ''. */
export function digestText(text) {
  return sha256Bytes(text ?? '')
}

/**
 * Pure: hex SHA-256 over the canonical (recursively key-sorted, minified)
 * serialization. Key order is not semantic and is normalized away; ARRAY order
 * is semantic — a reordered scenario list is a different list — and is not.
 */
export function digestJson(value) {
  return sha256Bytes(canonicalLeanJson(value))
}

function normalizedFlags(flags) {
  return Array.isArray(flags) ? [...new Set(flags.map(String))].sort() : []
}

/**
 * Pure: a short hex label for the generator that produced a run, or
 * UNKNOWN_FINGERPRINT when either half of the identity is missing.
 *
 * Version AND git sha, because neither alone is sufficient: VERSION moves
 * backwards, so one version string spans several trees; and a sha alone loses
 * the ordering the eligibility floor compares on. Flags are part of the
 * generator — a `--refine` run is not the same pipeline as a plain one — but
 * their ORDER is not, so the set is deduplicated and sorted first.
 */
export function provenanceFingerprint({ version, gitSha, flags } = {}) {
  const versionText = String(version ?? '').trim()
  const shaText = String(gitSha ?? '').trim()
  if (!versionText || !shaText) return UNKNOWN_FINGERPRINT
  return digestJson({
    version: versionText,
    git_sha: shaText,
    flags: normalizedFlags(flags),
  }).slice(0, FINGERPRINT_LENGTH)
}
