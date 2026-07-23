// Pure: fail-closed gate for coverage-contract v2 identity (fix A2, Task 3).
//
// A run carrying a v2 identity signal — the `coverage_contract_version: 2`
// marker in test_progress.md, or a v2-shaped execution-unit id
// (`scenario-NN--<surface>--<mode>`, executionUnitId.mjs) anywhere the run
// already tracks scenario ids — must never proceed through a v2 mutation
// path (execution-stage dispatch, standalone progress reconcile) without a
// readable frozen coverage_execution_manifest.json to back it. Before this
// guard, that combination fell through to runStage.mjs's legacy
// `depends_on`-array eligibility arm, which crashes with
// `TypeError: .every is not a function` on a v2 unit's string `depends_on`
// (parsed from test_progress.md's `**Depends on:**` line) — a hard crash,
// not just a silent under-gate. This module owns the one shared check both
// call sites (runStage.mjs's runExecution, progressReconciler.mjs's
// reconcileProgress) use so neither reimplements the signal detection.
//
// No I/O here: callers read the manifest/text themselves and pass the
// already-resolved values in.

import { isV2Document } from '../progress-tracking/parseTestProgress.mjs'
import { isV2UnitId } from './executionUnitId.mjs'

export const V2_MANIFEST_REQUIRED = 'V2_MANIFEST_REQUIRED'

// A v2-shaped header token (`### <id> — `) sniffed straight from raw markdown,
// independent of which branch parseTestProgress would take for this text. This
// catches the drift case the marker check alone cannot: a document whose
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
 * Pure: does this run carry a coverage-contract v2 identity signal? True
 * when `progressText` declares the v2 marker, OR any header token in
 * `progressText` is v2-shaped, OR any id in `scenarioIds` is v2-shaped.
 */
export function hasV2Signal({ progressText = null, scenarioIds = [] } = {}) {
  if (progressText !== null && isV2Document(progressText)) return true
  if (headerTokens(progressText).some(isV2UnitId)) return true
  return (scenarioIds || []).some(isV2UnitId)
}

/**
 * Pure: does `manifest` look like a readable, parsed frozen manifest? A
 * missing file (readJson(..., null)) or a caught parse failure should both
 * normalize to `null`/non-object before reaching here — this only checks
 * the shape once a value is in hand.
 */
export function isReadableManifest(manifest) {
  return manifest !== null && typeof manifest === 'object' && !Array.isArray(manifest)
}

/**
 * Pure: throw a typed `V2_MANIFEST_REQUIRED` error when `hasV2Signal(...)` is
 * true but `manifest` is not a readable frozen manifest. No-op otherwise —
 * including every true-v1 run, where hasV2Signal is always false. The
 * message is actionable: regenerate the manifest (re-run the test_plan
 * stage) or restore the frozen coverage_execution_manifest.json before
 * resuming.
 */
export function assertV2ManifestPresence({ progressText = null, scenarioIds = [], manifest, hint = '' } = {}) {
  if (!hasV2Signal({ progressText, scenarioIds })) return
  if (isReadableManifest(manifest)) return
  const err = new Error(
    'V2_MANIFEST_REQUIRED: this run carries a coverage-contract v2 identity '
    + '(a coverage_contract_version: 2 marker or a v2-shaped scenario id '
    + 'scenario-NN--surface--mode) but coverage_execution_manifest.json is '
    + 'missing or unreadable. Regenerate it by re-running the test_plan stage, '
    + 'or restore the frozen coverage_execution_manifest.json for this run '
    + `before resuming execution/reconcile.${hint ? ` (${hint})` : ''}`,
  )
  err.code = V2_MANIFEST_REQUIRED
  throw err
}
