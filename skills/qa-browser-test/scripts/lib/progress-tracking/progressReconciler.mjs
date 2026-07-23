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
import { readJson } from '../../../../../lib/json-io.mjs'
import {
  updateScenarioStepBoxes, updateScenarioStatus, updateStatusSummary, hasNonPendingStepBox,
  updateCheckBoxById,
} from './progressMdWriter.mjs'
import { SID_LINE_PATTERN } from './parseTestProgress.mjs'
import { readProgress, writeLegacyProgress } from './progressRepository.mjs'
import { resolveScenarioStatus } from '../scenario-execution/scenarioStatus.mjs'
import { reconcileSharded, reconcileV2Monolith } from './progressReconcileV2.mjs'
import { assertV2ManifestPresence, hasV2Signal } from '../coverage-contract/v2ManifestGuard.mjs'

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
  if (format === 'sharded') return reconcileSharded(runDir, parsed)
  if (/coverage_contract_version:\s*2\b/.test(md)) {
    return reconcileV2Monolith(runDir, md, parsed)
  }

  // Fix A2 (Task 3): fail closed before falling through to the v1 legacy loop
  // below. Reaching this point means the document carried neither the sharded
  // format nor the v2 marker — the ordinary v1 case. But a document whose
  // `coverage_contract_version: 2` marker line was lost (hand edit, partial
  // migration, truncation) while its section headers are still v2-shaped
  // (`scenario-NN--surface--mode`) would otherwise silently misread as v1: the
  // v1 loop below only ever scans `scenario_result_scenario-NN.json` files,
  // which a v2 unit's result (scenarios/<unitId>/result.json) never matches,
  // so it would find nothing and quietly "succeed" having reconciled zero
  // results. hasV2Signal's raw-header sniff (independent of which branch
  // parseTestProgress took for this text) catches that drift; a genuine v1
  // document never has a v2-shaped header, so this never fires for the v1
  // path proper — the existing v1 loop stays byte-identical.
  if (hasV2Signal({ progressText: md, scenarioIds: (parsed?.scenarios || []).map((s) => s.id) })) {
    const manifest = await readJson(join(runDir, 'coverage_execution_manifest.json'), null).catch(() => null)
    assertV2ManifestPresence({ progressText: md, manifest, hint: `runDir=${runDir}` })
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
// actual check-result journal file/schema is Task 6's concern (see runStage.mjs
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
