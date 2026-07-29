// I/O: replay step-tick + status updates against an existing test_progress artifact
// using on-disk result artifacts. Used by --reconcile-progress to bring
// already-completed runs up to date with the current schema.
//
// Two on-disk shapes, three replay strategies:
//   - v1 monolith: scans root-level scenario_result_scenario-NN.json files.
//   - v2 monolith: projects scenarios/<unitId>/result.json plus dispatched
//     no-result units into their anchored sections and removes obsolete stubs.
//   - sharded (canonical, Task 17): reads scenarios/<unitId>/result.json (the
//     CURRENT per-unit-rework layout every live v2 dispatch uses) and mutates
//     ONLY the owning unit's shard through the single-writer repository
//     (progressStore.mjs's mutateProgressUnit, actor 'runtime') — never a
//     whole-file patch. Status Summary is never written here: assembly
//     derives it fresh from live per-unit statuses on every read
//     (plan-shared-context.md: "summaries and aggregate snapshots are
//     derived").

import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { readJson, readJsonOrFailure } from '../../../../../lib/json-io.mjs'
import {
  updateScenarioStepBoxes, updateScenarioStatus, updateStatusSummary, hasNonPendingStepBox,
  updateCheckBoxById,
} from './progressMdWriter.mjs'
import { SID_LINE_PATTERN } from './parseTestProgress.mjs'
import { readProgress, writeLegacyProgress } from './progressRepository.mjs'
import { resolveScenarioStatus } from '../scenario-execution/scenarioStatus.mjs'
import { reconcileSharded, reconcileV2Monolith } from './progressReconcileV2.mjs'
import { assertManifestReadable, hasDeclaredV2Signal, hasV2ShapedHeaders } from '../coverage-contract/v2ManifestGuard.mjs'

// Fresh `/gm` variant of the parser's SID matcher so counting matches what the
// parser keys on (incl. the `$` end-anchor — won't count `<!-- sid: ... --> EXTRA`).
const SID_COUNT_RE = new RegExp(SID_LINE_PATTERN, 'gm')

// Pure: count scenario anchors in md. Migration-era files mix sid-tagged and
// untagged scenarios, so take the max of both counts rather than preferring one.
function countScenarioAnchors(md) {
  const sidCount = (md.match(SID_COUNT_RE) || []).length
  const headerCount = (md.match(/^### scenario-\d+\b/gm) || []).length
  return Math.max(sidCount, headerCount)
}

// Async: read expected scenario count from task.json (0 if absent/unreadable).
// A corrupt task.json (invalid JSON) re-throws so the guard is never silently
// disabled; a missing/unreadable file returns 0 (legacy runs have no count).
async function readExpectedCount(runDir) {
  let raw
  try {
    raw = await readFile(join(runDir, 'task.json'), 'utf8')
  } catch {
    return 0
  }
  const task = JSON.parse(raw) // SyntaxError on corrupt JSON propagates by design
  return Array.isArray(task.scenarios) ? task.scenarios.length : 0
}

// Every label here is written into test_progress.md and must round-trip back through
// parseTestProgress's STATUS_GLYPHS. Exported so a test can pin that agreement:
// `🚫 Blocked` was written here for a long time while the reader only knew `⛔ Blocked`,
// so every reconciled blocked scenario read back as 'pending' and was re-dispatched.
export const STATUS_LABEL = {
  pass: '✅ Pass',
  fail: '❌ Fail',
  blocked: '🚫 Blocked',
}

// I/O: Task 17 — real sharded reconciliation. Replays scenarios/<unitId>/
// result.json artifacts against a canonical progress store's OWNING shards
// through the single-writer mutateProgressUnit repository path (actor
// 'runtime'). A unit already off Pending — a prior live dispatch or reconcile
// pass already moved it is replayed through the same deterministic transform;
// mutateProgressUnit makes byte-identical repeats no-ops. Replaying terminal
// units is intentional: result.json remains authoritative if a stale projected
// status or reason needs correction.
export async function reconcileProgress(runDir) {
  let md
  let format
  let parsed
  try {
    ;({ assembledText: md, format, parsed } = await readProgress(runDir))
  } catch (err) {
    if (err.code === 'PROGRESS_MISSING') return { scenariosUpdated: 0, reason: 'no-progress-md' }
    throw err
  }
  // Fix A2 (part 2, controller-directed): fail closed at reconcileProgress's
  // very entry — before ANY of the three replay strategies below run (the
  // sharded single-writer mutateProgressUnit path, the v2-monolith whole-file
  // patch, or the v1 loop). The 4 pre-existing tests in
  // progressReconcilerV2Monolith.test.mjs that used to exercise "v2 marker
  // present, no manifest, reconcile succeeds" encoded the fail-open hole
  // itself — every real v2 run has a manifest frozen at Stage 2, so that
  // fixture shape was a test convenience, not a supported flow; those
  // fixtures were updated (this same commit) to write a valid frozen
  // manifest alongside the marker.
  //
  // Declared signal only here (the marker, or an already-parsed scenario id
  // that is v2-shaped) — the narrower "v2-shaped header but marker missing"
  // drift case is NOT this check's job; it's covered separately below by
  // hasV2ShapedHeaders, preserved as its own guard so each check's
  // responsibility stays distinct (see v2ManifestGuard.mjs).
  const declaredScenarioIds = (parsed?.scenarios || []).map((s) => s.id)
  const declaredSignal = hasDeclaredV2Signal({ progressText: md, scenarioIds: declaredScenarioIds })
  if (declaredSignal) {
    // Still normalized to "unreadable" — the typed decision is unchanged. What
    // changed is that the reason now reaches the message instead of being
    // dropped by a bare catch (see readJsonOrFailure).
    const { value: manifest, failure } = await readJsonOrFailure(join(runDir, 'coverage_execution_manifest.json'), null)
    assertManifestReadable({ signal: declaredSignal, manifest, hint: `runDir=${runDir}`, readFailure: failure })
  }

  if (format === 'sharded') return reconcileSharded(runDir, parsed)
  if (/coverage_contract_version:\s*2\b/.test(md)) {
    return reconcileV2Monolith(runDir, md, parsed)
  }

  // Fix A2 (Task 3, part 1) — narrow drift guard: reaching this point means
  // the document carried neither the sharded format nor the v2 marker AND no
  // already-parsed scenario id was v2-shaped (the declared check above didn't
  // fire) — the ordinary v1 case, PROBABLY. But a document whose
  // `coverage_contract_version: 2` marker line was lost (hand edit, partial
  // migration, truncation) while its section headers are still v2-shaped
  // (`scenario-NN--surface--mode`) parses via the v1 branch (which can never
  // produce a v2-shaped id from a header), so the declared check above cannot
  // see it. Without this, the v1 loop below — which only ever scans
  // `scenario_result_scenario-NN.json` files, a name a v2 unit's result
  // (scenarios/<unitId>/result.json) never matches — would find nothing and
  // quietly "succeed" having reconciled zero results. hasV2ShapedHeaders
  // sniffs the raw markdown directly, independent of which branch
  // parseTestProgress took; a genuine v1 document never has a v2-shaped
  // header, so this never fires for the v1 path proper.
  const headerDriftSignal = hasV2ShapedHeaders(md)
  if (headerDriftSignal) {
    const { value: manifest, failure } = await readJsonOrFailure(join(runDir, 'coverage_execution_manifest.json'), null)
    assertManifestReadable({ signal: headerDriftSignal, manifest, hint: `runDir=${runDir}`, readFailure: failure })
  }

  // Fail-loud guard: if task.json declares N>0 scenarios but the md matches 0 anchors,
  // the heading format has drifted — surfacing this early prevents silent 0-scenario runs.
  const expectedCount = await readExpectedCount(runDir)
  const anchorCount = countScenarioAnchors(md)
  if (expectedCount > 0 && anchorCount === 0) {
    throw new Error(
      `test_progress anchor mismatch: expected ${expectedCount} scenarios, matched 0 — heading format may have drifted`,
    )
  }

  const entries = await readdir(runDir)
  const resultFiles = entries.filter(f => /^scenario_result_scenario-\d+\.json$/.test(f)).sort()

  const counts = { pass: 0, fail: 0, blocked: 0, pending: 0 }
  let scenariosUpdated = 0

  for (const file of resultFiles) {
    const result = JSON.parse(await readFile(join(runDir, file), 'utf8'))
    if (!result.scenario_id) continue
    if (hasNonPendingStepBox(md, result.scenario_id)) {
      // Already reconciled — count toward totals but don't re-tick boxes.
      const status = ['pass', 'fail', 'blocked'].includes(result.status) ? result.status : 'blocked'
      counts[status] = (counts[status] || 0) + 1
      scenariosUpdated += 1
      continue
    }
    // Unknown statuses (degraded/error/typos) map to `blocked` — preserves the
    // "did not pass" signal without silently claiming success. Matches HANDOFF
    // Next Step #2 (don't coerce unknown → pass).
    const status = ['pass', 'fail', 'blocked'].includes(result.status) ? result.status : 'blocked'
    counts[status] = (counts[status] || 0) + 1
    md = updateScenarioStepBoxes(md, result.scenario_id, {
      status,
      stepsTotal: result.steps_total ?? 0,
      stepsPass: result.steps_pass ?? 0,
    })
    md = updateScenarioStatus(md, result.scenario_id, STATUS_LABEL[status])
    scenariosUpdated += 1
  }

  // Pending = total scenarios in the file minus those we just updated.
  const totalAnchors = countScenarioAnchors(md)
  counts.pending = Math.max(0, totalAnchors - scenariosUpdated)

  md = updateStatusSummary(md, {
    total: totalAnchors,
    completed: counts.pass,
    failed: counts.fail,
    blocked: counts.blocked,
    pending: counts.pending,
  })

  await writeLegacyProgress(runDir, md)
  return { scenariosUpdated, counts }
}

// ── Task 4 — v2 check reconciliation by check_id (coverage-contract v2) ────
//
// Reconciles a v2 test_progress.md's `**Checks:**` checkboxes from a journal
// of check results, by content (check_id) — NEVER by position (first-N). The
// actual check-result journal file/schema is Task 6's concern (see manifestPersist.mjs's
// "No check journal exists yet at the Stage-3 boundary (Task 6 owns it)"); this
// function only owns the reconcile-by-id operation itself, so Task 6 can drive
// it from whatever journal shape it produces, as long as each entry carries
// `{ check_id, status }`.

/**
 * Pure: reconcile every `{ check_id, status }` entry in `checkResults` against
 * `md`, ticking exactly the one `**Checks:**` line each entry's check_id
 * names (via updateCheckBoxById). Entries for a check_id not present in `md`
 * are silently skipped (matches updateCheckBoxById's own no-op contract) —
 * never falls back to ticking by position.
 *
 * @param {string} md
 * @param {Array<{check_id: string, status: 'pass'|'fail'|'blocked'}>} [checkResults]
 * @returns {string}
 */
export function reconcileChecksById(md, checkResults) {
  return (checkResults || []).reduce(
    (acc, result) => updateCheckBoxById(acc, result.check_id, result.status),
    md,
  )
}

// ── Task 7 — coverage-contract v3 semantic-ID reconciliation ───────────────
//
// v3-identifier handling ONLY (the integrity fixes above are separately owned
// and untouched): a v3 unit id is `campaign_<8hex>` or `check_<8hex>` plus an
// optional role/coordinate suffix (`:master`, `:canary:mandatory:<surface>`).
// Reconciliation is strictly by semantic-id CONTENT via updateCheckBoxById —
// entries carrying any other id shape are ignored, never matched positionally.
const V3_UNIT_ID_RE = /^(campaign|check)_[0-9a-f]{8}(:[A-Za-z0-9_/:.-]+)?$/

/**
 * Pure: tick each v3 unit's checkbox by its semantic id. Non-v3 ids are
 * skipped; unknown-but-valid ids fall through to updateCheckBoxById's own
 * no-op contract. Semantic ids in the markdown are preserved verbatim.
 *
 * @param {string} md
 * @param {Array<{unit_id: string, status: 'pass'|'fail'|'blocked'}>} [unitResults]
 * @returns {string}
 */
export function reconcileV3UnitsById(md, unitResults) {
  return (unitResults || []).reduce(
    (acc, result) => (V3_UNIT_ID_RE.test(result?.unit_id ?? '')
      ? updateCheckBoxById(acc, result.unit_id, result.status)
      : acc),
    md,
  )
}
