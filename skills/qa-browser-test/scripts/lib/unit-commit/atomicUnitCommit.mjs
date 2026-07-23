import { mkdir, readdir, copyFile, readFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { readJson, writeJsonAtomic, writeFileAtomic, nowIso } from '../../../../../lib/json-io.mjs'
import { resolveRepoRoot } from '../run-context/repoRoot.mjs'
import { appendObjectEndEvent, appendScenarioEndEvent } from './eventsLogger.mjs'
import { objectContainerDir, scenarioContainerDir, unitMetaPath, unitResultPath, unitCheckJournalPath, attemptResultPath, selectPromotableAttempt } from './unitContainer.mjs'
import { updateObjectStatusLocked, updateEntryStatus, isValidStatus } from '../object-provisioning/objectsManifest.mjs'
import { normalizeTiming } from './normalizeTiming.mjs'
import { normalizeErrors } from '../defect-detection/errorCodes.mjs'
import { reconcileFromDisk } from './reconciler.mjs'
import { auditScreenshots } from './screenshotAuditor.mjs'
import { aggregateRunUsage } from '../run-reporting/runUsageAggregator.mjs'
import { estimateUnitUsage } from '../run-reporting/usageEstimator.mjs'
import { runFindingsSync } from './findingsSyncRunner.mjs'
import { countFindings, readFindingsBeforeCache, readSharedFindingsForUnit } from './findingsTracker.mjs'
import { withCommitLock } from './commitLock.mjs'
import { mintFindingId } from './findingId.mjs'
import { maybeRecordToInventory } from '../object-provisioning/inventorySyncHook.mjs'
import { appendCheckEvent, isUnitBlockedBySetup } from '../coverage-contract/checkJournal.mjs'
import { extendResultWithChecks, pendingRequiredCheckIds } from '../coverage-contract/checkResult.mjs'
import { isV2UnitId } from '../coverage-contract/executionUnitId.mjs'
import { assertManifestReadable } from '../coverage-contract/v2ManifestGuard.mjs'
import { validateComponentRecord, deriveObjectStatus } from '../object-provisioning/componentReadiness.mjs'
import {
  OBJECT_RESULT_COMPONENTS_EMPTY,
  OBJECT_COMPONENT_STATUS_CONFLICT,
  OBJECT_RESULT_STATUS_CONFLICT,
  OBJECT_COMPONENT_EVIDENCE_INVALID,
} from '../object-provisioning/objectsErrors.mjs'

const COMPONENT_LEVEL_STATUSES = ['ready', 'failed']
const SCENARIO_STATUSES = ['pass', 'fail', 'blocked']

// Pure: whether `result` carries ANY component-aware evidence this task's validation must gate
// on — either the flat/legacy-commit shape (top-level `result.components[]`) or the matrix/page
// shape (`result.objects[]`, where an INDIVIDUAL object entry carries its own `components[]`).
// An objects[] entry with no `components` key stays legacy-valid — matrixStatusTransform
// (reconciler.mjs) still derives its status from the legacy per-object `status` field.
function hasComponentAwareEvidence(result) {
  if (Array.isArray(result?.components)) return true
  return Array.isArray(result?.objects) && result.objects.some((o) => Array.isArray(o?.components))
}

// Pure: whether a parsed result.json (canonical OR a not-yet-promoted attempt) is admissible
// for `kind`. Shared by the pre-copy attempt-promotion gate and the post-copy canonical read
// in commitUnitLocked below so the two passes can never diverge. A component-aware object
// result (`components` present somewhere — flat or per-object in a matrix page) may omit the
// legacy top-level `status` entirely — it is derived from the components instead
// (checkComponentAwareResult validates that evidence).
function assessCommitResult(result, kind) {
  const hasComponents = kind === 'object' && hasComponentAwareEvidence(result)
  const isValid = !!result && (
    kind === 'object'
      ? (isValidStatus(result.status) || hasComponents)
      : SCENARIO_STATUSES.includes(result.status)
  )
  return { hasComponents, isValid }
}

// Pure: validate ONE components[] array — shared by the flat/top-level shape and a single
// matrix objects[] entry's components[]. Checked in this order: empty first (a component-aware
// result must verify at least one component), then every component's OWN verification record
// (validateComponentRecord — malformed evidence must never reach commit), then each component's
// wrapper `status` against its own `verification.status` (must agree, and must be
// 'ready'/'failed' — 'unverified' is legacy/adapter-only semantics, never a fresh creator
// result). Returns `{ ok:true, status }` (the object-level status `deriveObjectStatus` derives
// from these now-trusted components) or `{ ok:false, code, message }`. `subject` names the
// object being validated in EMPTY/CONFLICT messages — `null` for the flat/top-level shape
// (message wording unchanged from before this fix), or an object id for a matrix entry.
function checkComponentsArray(components, subject = null) {
  const named = (msg) => (subject ? `object "${subject}": ${msg}` : msg)

  if (components.length === 0) {
    return {
      ok: false,
      code: OBJECT_RESULT_COMPONENTS_EMPTY,
      message: named('components[] is present but empty — a component-aware result must verify at least one component'),
    }
  }

  const evidenceErrors = components.flatMap((c, index) => {
    const check = validateComponentRecord(c?.verification)
    return check.ok ? [] : [{ index, component_id: c?.component_id, errors: check.errors }]
  })
  if (evidenceErrors.length > 0) {
    return {
      ok: false,
      code: OBJECT_COMPONENT_EVIDENCE_INVALID,
      message: named(`invalid component verification evidence: ${JSON.stringify(evidenceErrors)}`),
    }
  }

  const conflicted = components.find((c) =>
    !COMPONENT_LEVEL_STATUSES.includes(c?.status) || c.status !== c.verification.status)
  if (conflicted) {
    return {
      ok: false,
      code: OBJECT_COMPONENT_STATUS_CONFLICT,
      message: named(`component "${conflicted?.component_id}" status "${conflicted?.status}" must equal its `
        + `verification.status "${conflicted?.verification?.status}" (and be "ready" or "failed")`),
    }
  }

  const derived = deriveObjectStatus(components.map((c) => c.verification))
  return { ok: true, status: derived.status }
}

// Checklist 2 / Task 2 (fix A4), extended for matrix pages (fix A4 review, finding 3): pure —
// decide whether a component-aware object result is admissible BEFORE any canonical write, and
// what object-level status it derives to. Never throws; returns `{ ok:true, status }` or
// `{ ok:false, code, message }` for the caller to raise as a stable-`.code` Error — same
// code-identity pattern as objectsErrors.mjs.
//
// Two result shapes, mutually exclusive:
//   - Flat (legacy single-object commit): `result.components[]` at the top level. Validated via
//     checkComponentsArray, then the top-level `status` (if present) is checked against the
//     derived status — a mismatch is OBJECT_RESULT_STATUS_CONFLICT.
//   - Matrix (sub-object-v1 page): `result.objects[]`, where an individual entry MAY carry its
//     own `components[]`. Each such entry is validated the same way (checkComponentsArray,
//     "object "<id>"" naming it in EMPTY/CONFLICT messages), then that object's OWN `status` (if
//     present) is checked against ITS derived status. Objects with no `components` key are
//     skipped entirely (legacy-valid — Task 4's matrixStatusTransform still derives their status
//     from the legacy per-object `status` field). The page's own top-level `status` is passed
//     through unchanged on success — commitUnitLocked's objectStatus for a page commit has
//     always been the page-level status, never derived from one object's components.
function checkComponentAwareResult(result) {
  if (Array.isArray(result.components)) {
    const check = checkComponentsArray(result.components)
    if (!check.ok) return check
    if (result.status !== undefined && result.status !== check.status) {
      return {
        ok: false,
        code: OBJECT_RESULT_STATUS_CONFLICT,
        message: `result.status "${result.status}" conflicts with the status derived from `
          + `components[] ("${check.status}")`,
      }
    }
    return check
  }

  const objects = Array.isArray(result.objects) ? result.objects : []
  for (const obj of objects) {
    if (!Array.isArray(obj?.components)) continue
    const check = checkComponentsArray(obj.components, obj?.id)
    if (!check.ok) return check
    if (obj.status !== undefined && obj.status !== check.status) {
      return {
        ok: false,
        code: OBJECT_RESULT_STATUS_CONFLICT,
        message: `object "${obj.id}" status "${obj.status}" conflicts with the status derived `
          + `from its components[] ("${check.status}")`,
      }
    }
  }
  return { ok: true, status: result.status }
}

// Effect boundary: raise `check`'s rejection as an Error carrying its stable `.code` — the
// same shape RESULT_INVALID/V2_MANIFEST_REQUIRED already use, so every caller (CLI, tests)
// dispatches on `err.code` alone.
function throwIfRejected(check) {
  if (check.ok) return
  const err = new Error(`${check.code}: ${check.message}`)
  err.code = check.code
  throw err
}

export async function commitUnit({ runDir, kind, unitId, agentName, agentRuntime, fallbackUsed = false, attempt = 1, generation = 1, parallel = false }) {
  return withCommitLock(runDir, () => commitUnitLocked({ runDir, kind, unitId, agentName, agentRuntime, fallbackUsed, attempt, generation, parallel }))
}

// coverage-contract v2 (Task 6): the atomic MARK-CHECK commit boundary — reuses commitUnit's
// lock-then-write pattern, scoped to a single check-state-transition event instead of a
// whole unit. Called once per journaled check event during a unit's execution (many times
// per unit); commitUnit (above) remains the once-per-unit final result.json boundary and
// picks up whatever the journal has accumulated by then (see commitUnitLocked below).
//
// appendCheckEvent enforces generation-fencing and terminal-evidence sufficiency/redaction
// BEFORE anything is written — a rejected append (stale generation, unknown status, missing
// evidence) throws and leaves the on-disk journal completely untouched.
export async function commitCheck({ runDir, kind = 'scenario', unitId, checkId, status, checkKind = 'value', attempt = 1, generation = 1, evidence = null }) {
  return withCommitLock(runDir, () => commitCheckLocked({ runDir, kind, unitId, checkId, status, checkKind, attempt, generation, evidence }))
}

async function commitCheckLocked({ runDir, kind, unitId, checkId, status, checkKind, attempt, generation, evidence }) {
  // Review follow-up (fix A2, Task 3): fail closed on a v2-shaped unitId with no
  // readable frozen manifest BEFORE any of this function's own writes — mkdir,
  // the check journal append, result.json rewrite. Without this, the manifest
  // guard happens only much later in commitUnitLocked's reconcileFromDisk, by
  // which point check_journal.json is already written — a genuine mutation-before-guard bug.
  if (isV2UnitId(unitId)) {
    const manifestForGuard = await readJson(join(runDir, 'coverage_execution_manifest.json'), null).catch(() => null)
    assertManifestReadable({ signal: true, manifest: manifestForGuard, hint: `runDir=${runDir} unitId=${unitId}` })
  }

  const containerDir = kind === 'object'
    ? objectContainerDir(runDir, unitId)
    : scenarioContainerDir(runDir, unitId)
  await mkdir(containerDir, { recursive: true })

  const journalPath = unitCheckJournalPath(containerDir)
  const journal = await readJson(journalPath, [])
  // Throws BEFORE any write on rejection (stale generation / bad status / insufficient
  // terminal evidence) — atomicity means a rejected append never touches disk.
  const nextJournal = appendCheckEvent(journal, { check_id: checkId, status, kind: checkKind, attempt, generation, evidence })
  await writeJsonAtomic(journalPath, nextJournal)

  return { journal: nextJournal, unit_blocked: isUnitBlockedBySetup(nextJournal) }
}

async function commitUnitLocked({ runDir, kind, unitId, agentName, agentRuntime, fallbackUsed, attempt, generation, parallel = false }) {
  // Review follow-up (fix A2, Task 3): fail closed on a v2-shaped unitId with no
  // readable frozen manifest BEFORE any of this function's own writes — mkdir,
  // attempt promotion, the result.json rewrite, object status, events, findings.
  // Without this, reconcileFromDisk's OWN guard (unit-commit/reconciler.mjs) still
  // catches the same condition, but only at the very end of this function, by
  // which point events.jsonl already has a scenario_end/object_end appended and
  // result.json may already have been rewritten — a genuine mutation-before-guard
  // bug. `.catch(() => null)` normalizes a corrupt-JSON manifest read to
  // "unreadable" too, same as every other guard call site.
  if (isV2UnitId(unitId)) {
    const manifestForGuard = await readJson(join(runDir, 'coverage_execution_manifest.json'), null).catch(() => null)
    assertManifestReadable({ signal: true, manifest: manifestForGuard, hint: `runDir=${runDir} unitId=${unitId}` })
  }

  const containerDir = kind === 'object'
    ? objectContainerDir(runDir, unitId)
    : scenarioContainerDir(runDir, unitId)
  await mkdir(containerDir, { recursive: true })

  // Fenced promote: read the attempts/ staging dir (if any) and promote ONLY the
  // current generation to canonical. A run with no attempts/ falls through to the
  // canonical path unchanged (back-compat with the serial executor).
  //
  // Bug fix (checklist-3 Task 3 / A8 scratch isolation regression, commit 02745767):
  // buildExecutionRequests unconditionally mkdirs attempts/<gen>/scratch/ for EVERY
  // dispatch, serial included — but the serial executor's manifest still points
  // output_file at the CANONICAL result.json, never the attempt dir. That leaves a
  // bare attempts/<gen>/ containing only scratch/, no result.json. A generation only
  // counts as "present" when attempts/<gen>/result.json actually exists on disk — a
  // scratch-only, not-yet-run attempt dir must never be promoted. Same guard
  // commitBatch.mjs's classifyUnpromoted already applies via this identical
  // attemptResultPath + existsSync check.
  const attemptsRoot = join(containerDir, 'attempts')
  const presentGenerations = (await readdir(attemptsRoot).catch(() => []))
    .map(Number)
    .filter(n => Number.isInteger(n) && n >= 1 && existsSync(attemptResultPath(runDir, kind, unitId, n)))
  const promoteDecision = selectPromotableAttempt({ presentGenerations, currentGeneration: generation })
  if (promoteDecision.promote) {
    const src = attemptResultPath(runDir, kind, unitId, promoteDecision.generation)
    // Review follow-up (fix A4 review): validate the ATTEMPT's own result BEFORE promoting it
    // to canonical. Previously copyFile ran unconditionally here, and only the (now-canonical)
    // copy was read + validated further down — so a parallel-lane bad-evidence result mutated
    // the canonical file an instant before its own rejection, visible to any other lane reading
    // canonical in that window. Reading + checking pre-copy means a rejected attempt never
    // touches canonical at all. This hoist also hardens the pre-existing RESULT_INVALID check
    // for free in this one branch (a promotable-but-structurally-invalid attempt now rejects
    // before copyFile too) — the non-promoted branches (no attempts / stale generation) are
    // untouched and still read+validate canonical exactly as before.
    const attemptResult = await readJson(src, null)
    const attemptCheck = assessCommitResult(attemptResult, kind)
    if (!attemptCheck.isValid) {
      const err = new Error(`RESULT_INVALID: ${src} missing required status`)
      err.code = 'RESULT_INVALID'
      throw err
    }
    if (attemptCheck.hasComponents) throwIfRejected(checkComponentAwareResult(attemptResult))
    await copyFile(src, unitResultPath(containerDir))
  }
  // reason 'current_generation_absent' or 'no_attempts' → leave canonical as-is;
  // the readJson below will surface RESULT_INVALID if canonical is also missing.

  const result = await readJson(unitResultPath(containerDir), null)
  const { hasComponents, isValid: isResultValid } = assessCommitResult(result, kind)
  if (!isResultValid) {
    const err = new Error(`RESULT_INVALID: ${unitResultPath(containerDir)} missing required status`)
    err.code = 'RESULT_INVALID'
    throw err
  }

  // Validated BEFORE any of this function's own writes (mkdir above is idempotent on an
  // already-existing container; nothing else has written yet) — same guard-placement
  // discipline as the v2-manifest guard above: a rejection here leaves the run dir
  // byte-stable (no manifest, meta, event, or usage write for this commit attempt).
  const componentCheck = hasComponents ? checkComponentAwareResult(result) : null
  if (componentCheck) throwIfRejected(componentCheck)
  const objectStatus = kind === 'object' ? (hasComponents ? componentCheck.status : result.status) : undefined

  const rawErrors = result.errors ?? []
  const canonicalErrors = normalizeErrors(rawErrors)
  // WARN only for codes coerced on THIS pass (the raw code differs from the canonical).
  // original_code persists on disk after the first commit, so it cannot be the warn trigger
  // — otherwise every re-commit of an already-coerced unit would re-warn spuriously.
  const coercedThisPass = canonicalErrors.filter((e, i) => e.original_code !== undefined && rawErrors[i]?.code !== e.code)
  if (coercedThisPass.length > 0) {
    const summary = coercedThisPass.map(e => `${e.original_code}→${e.code}`).join(', ')
    console.warn(`[atomicUnitCommit] error codes coerced for ${unitId}:`, summary)
  }
  // coverage-contract v2 (Task 6): fold in check_results/fingerprints/coverage_depth
  // whenever this unit has manifest-owned checks — a pure v1 run (no
  // coverage_execution_manifest.json) or a v2 unit with no checks assigned to it (e.g. an
  // object) leaves `resultWithChecks` byte-identical to `result`, so v1 result.json shape
  // is preserved exactly. deriveCheckResults/extendResultWithChecks (checkResult.mjs)
  // already default un-journaled checks sanely, so an empty/missing journal is fine here.
  const coverageManifest = kind === 'scenario' ? await readJson(join(runDir, 'coverage_execution_manifest.json'), null) : null
  const unitChecks = (coverageManifest?.checks || []).filter((c) => c.unit_id === unitId)
  const errorsChanged = JSON.stringify(result.errors) !== JSON.stringify(canonicalErrors)
  let resultWithChecks = errorsChanged ? { ...result, errors: canonicalErrors } : result
  if (unitChecks.length > 0) {
    const journal = await readJson(unitCheckJournalPath(containerDir), [])
    const unit = (coverageManifest.execution_units || []).find((u) => u.id === unitId) || null
    resultWithChecks = extendResultWithChecks(resultWithChecks, journal, { ...coverageManifest, checks: unitChecks }, unit)
    // Diagnostic ONLY (P1 #374): committing with required checks still `pending` is a
    // coverage hole the operator has to act on, and until now nothing said WHICH checks
    // were missing. Deliberately does not change result.status or the commit outcome —
    // the coverage gate (runStage.mjs) remains the sole enforcement point.
    const pendingIds = pendingRequiredCheckIds(resultWithChecks.check_results)
    if (pendingIds.length > 0) {
      console.warn(`[atomicUnitCommit] required checks still pending for ${unitId}: ${pendingIds.join(', ')}`)
    }
  }
  // WRITE back only when the result actually changed (error normalization and/or the v2
  // extension), so reconcileFromDisk and auditScreenshots see canonical codes without
  // churning result.json on every re-commit.
  if (JSON.stringify(resultWithChecks) !== JSON.stringify(result)) {
    await writeJsonAtomic(unitResultPath(containerDir), resultWithChecks)
  }

  if (kind === 'object') {
    // Checklist 2 / Task 4 (fix A4, page-id gap): a matrix (sub-object-v1) commit's `unitId`
    // is a PAGE id (e.g. "1.2" — see objectCreatorBuilder.mjs's buildPageBuilderRequest, which
    // sets QA_BROWSER_UNIT_ID to the page id, not any one object's id), and `result.objects[]`
    // carries the per-object outcomes for that page. objectsManifest.mjs's updateEntryStatus
    // has no manifest row for a page itself (sub-object-v1 entries are keyed by object id) —
    // it recognizes a page id and applies per-object updates from `fields.objects` instead of
    // the scalar `status`/`errors`/etc used for a single-object entry (which have nowhere to
    // land on a page). This is the narrowest addition: pass `objects: result.objects` through
    // whenever the committed result is page-shaped; the scalar fields below are simply
    // ignored by that branch. A single-object (flat) commit is unaffected — `result.objects`
    // is undefined there, so this key is omitted exactly as before.
    const isMatrixPageResult = Array.isArray(result.objects)
    // Task 8b: routed through the locked variant — this whole function body
    // (commitUnitLocked) already runs inside commitUnit's withCommitLock, so
    // acquiring a second (non-reentrant) lock here would deadlock. Missing
    // manifest → null (skip, unchanged contract); a legacy monolith throws
    // OBJECTS_MIGRATION_REQUIRED and propagates as this commit's failure.
    await updateObjectStatusLocked(runDir, (manifest) => updateEntryStatus(manifest, unitId, {
      status: objectStatus,
      errors: canonicalErrors,
      result_path: `objects/${unitId}/result.json`,
      last_attempt_at: result.completed_at ?? nowIso(),
      attempts: attempt,
      // Task 2 pass-through only — Task 4 formalizes derivation storage inside
      // objectsManifest.mjs itself; this task just carries components[] onto the entry.
      ...(hasComponents ? { components: result.components } : {}),
      ...(isMatrixPageResult ? { objects: result.objects } : {}),
    }))
  }

  const run = await readJson(join(runDir, 'run.json'), null)
  const stRunDir = run?.strategy_test_run_dir

  // Per-scenario findings (#7): the executor captures live into the SHARED
  // strategyTestRunDir/findings.jsonl (never the per-unit path), tagging each record with
  // its unit_id. Hydrate the per-unit file from the shared store, filtered by unit_id —
  // race-safe under parallel lanes, unlike a before/after count delta which misattributes
  // one lane's findings to another. Only when the shared store owns records for this unit;
  // never clobber a per-unit file written directly (resume / legacy direct writes).
  const perUnitFindingsPath = join(containerDir, 'findings.jsonl')
  if (stRunDir) {
    const owned = await readSharedFindingsForUnit(join(stRunDir, 'findings.jsonl'), unitId)
    if (owned.length > 0) {
      await writeFileAtomic(perUnitFindingsPath, owned.map(r => JSON.stringify(r)).join('\n') + '\n')
    }
  }

  // Stamp committer-assigned finding_id (<unit_id>:<gen>:<seq>) on any record lacking one,
  // and count from THIS file.
  let findingsCaptured = 0
  try {
    const raw = await readFile(perUnitFindingsPath, 'utf8')
    // F9: log a warn (with unitId + truncated line) for each malformed line instead of silently dropping.
    const records = raw.split('\n').filter(l => l.trim()).map(l => {
      try { return JSON.parse(l) } catch {
        console.warn(`[atomicUnitCommit] malformed findings.jsonl line for ${unitId} (dropped):`, l.slice(0, 120))
        return null
      }
    }).filter(Boolean)
    const stamped = records.map((rec, seq) =>
      (typeof rec.finding_id === 'string' && rec.finding_id.length > 0)
        ? rec
        : { ...rec, finding_id: mintFindingId({ unitId: unitId, generation, seq }) })
    findingsCaptured = stamped.length
    if (stamped.some((r, i) => r !== records[i])) {
      // F5: use atomic write (temp+rename) to prevent truncated findings.jsonl on crash.
      await writeFileAtomic(perUnitFindingsPath, stamped.map(r => JSON.stringify(r)).join('\n') + '\n')
    }
  } catch (e) {
    if (e.code !== 'ENOENT') throw e
    findingsCaptured = 0
  }
  let findingsBefore = 0
  let findingsAfter = 0
  let findingsSynced = []
  if (stRunDir) {
    findingsBefore = await readFindingsBeforeCache(containerDir)
    findingsAfter = await countFindings(stRunDir)
    if (findingsAfter > findingsBefore) {
      try {
        const sync = runFindingsSync({ strategyTestRunDir: stRunDir, repoRoot: resolveRepoRoot() })
        if (!sync.ok) {
          console.warn(`[atomicUnitCommit] findings sync failed for ${unitId}:`, sync.error)
        }
        findingsSynced = sync.syncedFiles ?? []  // F8: syncedFiles is absent when !sync.ok
      } catch (e) {
        console.warn(`[atomicUnitCommit] findings sync threw for ${unitId}:`, e.message)
      }
    }
  }

  if (kind === 'object' && findingsSynced.length > 0) {
    await updateObjectStatusLocked(runDir, (manifest) =>
      updateEntryStatus(manifest, unitId, { findings_synced_files: findingsSynced }))
  }

  const ts = nowIso()
  if (kind === 'object') {
    await appendObjectEndEvent(runDir, { stage: 'object_creation', attempt, object_name: unitId, status: objectStatus, timestamp: ts }, { locked: true })
    try {
      const sync = await maybeRecordToInventory({ runDir, unitId, result, repoRoot: resolveRepoRoot() })
      if (!sync.recorded && sync.reason && sync.reason !== 'disabled' && sync.reason !== 'not-created') {
        console.warn(`[inventory-sync] skipped for ${unitId}: ${sync.reason}`)
      }
    } catch (e) {
      console.warn(`[inventory-sync] threw for ${unitId}:`, e.message)
    }
  } else {
    await appendScenarioEndEvent(runDir, { stage: 'execution', attempt, scenario_id: unitId, status: result.status, timestamp: ts }, { locked: true })
  }

  const { moved: screenshots_count } = await auditScreenshots(runDir, { kind, name: unitId }, { parallel })
  await reconcileFromDisk(runDir, { locked: true })

  const priorMeta = await readJson(unitMetaPath(containerDir), null)
  const timing = normalizeTiming({
    startedAt: result.started_at ?? null,
    completedAt: result.completed_at ?? null,
    priorStartedAt: priorMeta?.started_at ?? null,
  })

  const meta = {
    [kind === 'object' ? 'object_name' : 'scenario_id']: unitId,
    agent_name: agentName ?? (kind === 'object' ? 'qa-object-creator' : 'qa-scenario-executor'),
    agent_runtime: agentRuntime ?? 'claude',
    fallback_used: fallbackUsed,
    attempt,
    started_at: timing.started_at,
    completed_at: timing.completed_at,
    timing_anomaly: timing.timing_anomaly,
    findings_before: findingsBefore,
    findings_after: findingsAfter,
    findings_captured: findingsCaptured,
    findings_synced_files: findingsSynced,
    nothing_durable: result.nothing_durable ?? false,
    screenshots_count,
    result_path: kind === 'object' ? `objects/${unitId}/result.json` : `scenarios/${unitId}/result.json`,
    usage_path: kind === 'object' ? `objects/${unitId}/usage.json` : `scenarios/${unitId}/usage.json`,
    written_at: nowIso(),
  }
  await writeJsonAtomic(unitMetaPath(containerDir), meta)

  const detectedModel = process.env.QA_BROWSER_MODEL_ID ?? 'claude-opus-4-7'
  const unitUsagePath = join(runDir, meta.usage_path)
  const sidecar = await estimateUnitUsage({ runDir, kind, unitId, model: detectedModel })
  await writeJsonAtomic(unitUsagePath, sidecar)

  const usage = await aggregateRunUsage({ runDir })
  await writeJsonAtomic(join(runDir, 'run_usage.json'), usage.canonical)

  return { meta, findingsSynced }
}
