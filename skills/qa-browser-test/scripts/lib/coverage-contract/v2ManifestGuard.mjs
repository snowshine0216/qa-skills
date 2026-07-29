// Pure: fail-closed gate for coverage-contract v2 identity (fix A2). A run
// carrying a v2 identity signal — the `coverage_contract_version: 2` marker
// in test_progress.md, or a v2-shaped execution-unit id
// (`scenario-NN--<surface>--<mode>`, executionUnitId.mjs) anywhere the run
// already tracks scenario ids (task.json, on-disk scenario results) — must
// never proceed through a v2 mutation path (execution-stage dispatch,
// standalone progress reconcile, the reconcile-from-disk repair path)
// without a readable frozen coverage_execution_manifest.json to back it.
//
// Before this guard, that combination fell through to the legacy
// `depends_on`-array eligibility arm, which crashes with
// `TypeError: .every is not a function` on a v2 unit's string `depends_on`
// (parsed from test_progress.md's `**Depends on:**` line) — a hard crash,
// not just a silent under-gate. This module owns the one shared check every
// call site (pipeline/executionStage.mjs's runExecution,
// progressReconciler.mjs's reconcileProgress, unit-commit/reconciler.mjs's
// reconcileFromDisk) uses so none of them reimplements signal detection or
// the validity contract.
//
// No I/O here: callers read the manifest/text themselves and pass the
// already-resolved values in.

import { isV2Document } from '../progress-tracking/parseTestProgress.mjs'
import { isV2UnitId } from './executionUnitId.mjs'

export const V2_MANIFEST_REQUIRED = 'V2_MANIFEST_REQUIRED'

// A v2-shaped header token (`### <id> — `) sniffed straight from raw markdown,
// independent of which branch parseTestProgress would take for this text. This
// catches the drift case the declared signal below cannot: a document whose
// `<!-- coverage_contract_version: 2 -->` line was lost (hand edit, partial
// migration, truncation) but whose section headers are still v2-shaped —
// parseTestProgress's v1 branch cannot produce a v2-shaped parsed id (its
// header grammar requires a bare `scenario-\d+` immediately before the em
// dash), so that drift is invisible to anything reading only parsed output.
const HEADER_TOKEN_RE = /^### (\S+) — /gm

function headerTokens(text) {
  if (typeof text !== 'string') return []
  return [...text.matchAll(HEADER_TOKEN_RE)].map((match) => match[1])
}

/**
 * Pure: does raw markdown carry a v2-shaped header token, regardless of
 * whether the v2 marker is present? This is the narrow, standalone check for
 * the "marker lost but headers still v2-shaped" drift case — callers that
 * already have the marker/scenarioIds signal covered elsewhere (see
 * hasDeclaredV2Signal) use this to catch the one case that signal cannot.
 */
export function hasV2ShapedHeaders(progressText) {
  return headerTokens(progressText).some(isV2UnitId)
}

/**
 * Pure: the DECLARED v2 identity signal — the document's own
 * `coverage_contract_version: 2` marker, or any id in `scenarioIds` (e.g.
 * task.json's scenarios, or on-disk scenarios/<id>/result.json ids) that is
 * v2-shaped. Deliberately does NOT include the raw header sniff above —
 * combine with hasV2ShapedHeaders (see hasV2Signal) when the caller also
 * needs to catch a marker-lost-but-header-still-v2-shaped document.
 */
export function hasDeclaredV2Signal({ progressText = null, scenarioIds = [] } = {}) {
  if (progressText !== null && isV2Document(progressText)) return true
  return (scenarioIds || []).some(isV2UnitId)
}

/**
 * Pure: the full v2 identity signal — hasDeclaredV2Signal OR a raw v2-shaped
 * header token even without the marker. Used where a single call site owns
 * the entire "any v2 signal at all" check (pipeline/executionStage.mjs's
 * runExecution).
 */
export function hasV2Signal({ progressText = null, scenarioIds = [] } = {}) {
  return hasDeclaredV2Signal({ progressText, scenarioIds }) || hasV2ShapedHeaders(progressText)
}

/**
 * Pure: does `manifest` look like a readable, VALID frozen v2 manifest? A
 * missing file (readJson(..., null)) or a caught parse failure should both
 * normalize to `null`/non-object before reaching here. "Valid" here is
 * structural only — parses as an object, declares
 * `coverage_contract_version: 2`, and carries a non-empty `execution_units`
 * array. Full staleness/content-hash freshness checking is NOT this
 * function's job — that belongs to manifestGeneration.mjs
 * (generateCoverageExecutionManifest / manifestStaleGuard.mjs's assertManifestNotStale).
 */
export function isReadableManifest(manifest) {
  return manifest !== null
    && typeof manifest === 'object'
    && !Array.isArray(manifest)
    && manifest.coverage_contract_version === 2
    && Array.isArray(manifest.execution_units)
    && manifest.execution_units.length > 0
}

/**
 * Pure: throw a typed `V2_MANIFEST_REQUIRED` error when `signal` is true but
 * `manifest` is not a readable, valid frozen manifest. No-op otherwise. The
 * lower-level primitive every call site's own signal computation feeds —
 * kept separate from signal detection so each caller can combine exactly the
 * signal(s) relevant to where it sits (see hasDeclaredV2Signal/
 * hasV2ShapedHeaders/hasV2Signal above).
 */
export function assertManifestReadable({ signal, manifest, hint = '', readFailure = null } = {}) {
  if (!signal) return
  if (isReadableManifest(manifest)) return
  // "missing, unreadable, or not a valid frozen manifest" is three findings with
  // three different remediations, and the caller's reader knows which one it hit
  // — it is the last frame that still has the path, the byte count and
  // empty-vs-truncated. `readFailure` is the caller's describeReadFailure
  // string; it is null for a merely ABSENT file, where there is nothing to
  // report beyond the absence the sentence already covers.
  const because = readFailure ? ` The file is present and could not be read: ${readFailure}` : ''
  const err = new Error(
    'V2_MANIFEST_REQUIRED: this run carries a coverage-contract v2 identity '
    + '(a coverage_contract_version: 2 marker or a v2-shaped scenario id '
    + 'scenario-NN--surface--mode) but coverage_execution_manifest.json is '
    + 'missing, unreadable, or not a valid frozen v2 manifest. Regenerate it '
    + 'by re-running the test_plan stage, or restore the frozen '
    + 'coverage_execution_manifest.json for this run before resuming '
    + `execution/reconcile.${because}${hint ? ` (${hint})` : ''}`,
  )
  err.code = V2_MANIFEST_REQUIRED
  throw err
}

/**
 * Pure: convenience wrapper over assertManifestReadable for the common case
 * where a caller wants the FULL combined signal (hasV2Signal) computed from
 * progressText + scenarioIds in one call — this is what
 * pipeline/executionStage.mjs's runExecution guard uses.
 */
export function assertV2ManifestPresence({
  progressText = null, scenarioIds = [], manifest, hint = '', readFailure = null,
} = {}) {
  assertManifestReadable({ signal: hasV2Signal({ progressText, scenarioIds }), manifest, hint, readFailure })
}
