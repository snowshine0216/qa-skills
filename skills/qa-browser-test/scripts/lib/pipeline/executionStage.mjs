// skills/qa-browser-test/scripts/lib/pipeline/executionStage.mjs
// Slice 7b (Task 12b) of the runStage.mjs decomposition (see
// docs/2026-07-27-qa-browser-test-runstage-decomposition/). Relocated verbatim
// from runStage.mjs: the execution stage driver, runExecution — at 565 AST
// lines, the largest single function in this project and the most entangled
// (13 test files drive it through a real subprocess). Its only surviving
// caller is the STAGE_HANDLERS dispatch table, which Slice 8 moved on into
// pipeline/stageDispatch.mjs. Slice 7a already moved the six-symbol v3 execution-dispatch cluster
// this function depends on into coverage-contract/v3ExecutionDispatch.mjs
// (later split by this same slice into v2SchedulerSideEffects.mjs's v2 half and
// v3ExecutionDispatch.mjs's v3 half — see that module for detail); this
// slice moves runExecution itself into its own module.

import { join } from 'node:path'
import {
  saveState, updateScenarioStatus,
  beginStageWithEvent, finishStageWithEvent,
} from '../run-context/workflowState.mjs'
import { parseTestProgress, reconcileScenariosWithTask } from '../progress-tracking/parseTestProgress.mjs'
import { partitionExecutableScenarios } from '../scenario-execution/executableScenarios.mjs'
import { buildExecutionPlan, buildScenarioManifest, buildScenarioBatchManifest, filterByIds, loadExecBriefing } from '../scenario-execution/scenarioRunner.mjs'
import { assertRequiredEnv } from '../browser-session/manifestPreflight.mjs'
import { planEndOfRunScratchGc } from '../scenario-execution/phase2Wiring.mjs'
import { laneSessionNames } from '../browser-session/sessionName.mjs'
import { resolveLaneCount } from '../environment/envParser.mjs'
import { initProgressFile, updateProgressFile } from '../progress-tracking/progressTracker.mjs'
import { readProgressTextOrNull, resolveProgressPath } from '../progress-tracking/progressRead.mjs'
import { readJson, writeJson, fileExists, nowIso } from '../../../../../lib/json-io.mjs'
import { debugAppend, formatDebugEntry } from '../run-context/debugLog.mjs'
import { appendScenarioEndEvent, appendProgressEvent, readEvents } from '../unit-commit/eventsLogger.mjs'
import { scenarioContainerDir, unitResultPath, unitMetaPath } from '../unit-commit/unitContainer.mjs'
import { readObjectsManifest } from '../object-provisioning/objectsManifest.mjs'
import { readProgress, writeLegacyProgress } from '../progress-tracking/progressRepository.mjs'
import { resolveScenarioStatus } from '../scenario-execution/scenarioStatus.mjs'
import { selectEligibleUnits } from '../coverage-contract/eligibility.mjs'
import { isSchedulingBlocked, isObjectEntryReady } from '../coverage-contract/unitScheduling.mjs'
import { buildEligibilityInputs, hasReopenableBlockedUnit } from '../coverage-contract/eligibilityInputs.mjs'
import { persistBlockedReasons } from '../coverage-contract/blockedReasons.mjs'
import { buildExecutionRequests } from '../scenario-execution/executionRequests.mjs'
import { assertV2ManifestPresence, hasV2Signal } from '../coverage-contract/v2ManifestGuard.mjs'
import { materializeAndQuarantine } from '../unit-commit/quarantineStore.mjs'
import { spawnSignal } from './spawnSignal.mjs'
import { hasAnyScenarioResult, findJustCompletedZeroFindingsScenario } from '../unit-commit/findingsSummary.mjs'
import { assertV3RolloutMode } from '../coverage-contract/v3RolloutGuard.mjs'
import { applyV2SchedulerSideEffects } from '../coverage-contract/v2SchedulerSideEffects.mjs'
import { runV3Execution } from '../coverage-contract/v3ExecutionDispatch.mjs'

export async function runExecution(state, opts) {
  const { task, run } = state
  if (task.stages.execution.status === 'completed') {
    // Review finding #1: re-evaluate ONLY the units this stage itself scheduling-blocked
    // (DEPENDENCY_UNMET/SETUP_BLOCKED — never RETRY_EXHAUSTED) against CURRENT deps/setup
    // state before accepting the stage as permanently done. If at least one is eligible
    // now, fall through into the exact same resume path an 'in_progress' execution stage
    // already takes below — beginStageWithEvent further down reopens the stage as part of
    // its normal bookkeeping, and the real selection re-checks every candidate for real
    // (this probe only decides whether to bother at all). Otherwise: no reopen, no loop,
    // idempotent — return exactly as before this fix.
    if (!(await hasReopenableBlockedUnit({ task, runDir: opts.runDir }))) return state
  }

  // `.catch(() => null)` normalizes a corrupt/unparseable manifest to "absent" for this
  // v3-detection read, exactly as the fix-A2 v2 guard a few lines below already does.
  // readJson's `null` default only covers ENOENT — a truncated/hand-mangled file still
  // raises a raw JSON.parse SyntaxError. Leaving that unguarded here would let it escape
  // AHEAD of the typed V2_MANIFEST_REQUIRED decision this stage owns for exactly that
  // shape (see unit-commit/reconciler.mjs, which explicitly defers the corrupt case to
  // runExecution). Unreadable bytes are not a v3 manifest, so failing to detect v3 and
  // falling through to the v2 guard is the correct, fail-closed reading.
  const frozenCoverageManifest = await readJson(join(opts.runDir, 'coverage_execution_manifest.json'), null).catch(() => null)
  if (frozenCoverageManifest?.coverage_contract_version === 3) {
    assertV3RolloutMode()
    return runV3Execution(state, opts, frozenCoverageManifest)
  }

  const progressBeforeReconcile = await readProgressTextOrNull(opts.runDir)

  // Fix A2 (Task 3): fail closed BEFORE any v2 mutation — reconcileProgress
  // (the very next line) is itself a write, and everything after it builds
  // task.json off what it wrote. A v2 identity signal (the coverage_contract_
  // version: 2 marker, or a v2-shaped scenario id already tracked in
  // task.json) without a readable frozen coverage_execution_manifest.json
  // used to fall through to the legacy `depends_on`-array eligibility arm
  // below and crash with `TypeError: .every is not a function` (a v2 unit's
  // depends_on is a descriptive STRING, parsed from the **Depends on:** line,
  // not the array `.every()` expects) — or silently mis-track a v2 run as v1.
  // No-op for every true-v1 run (hasV2Signal is false: no marker, no v2-shaped
  // id anywhere) WITHOUT reading the manifest file at all, so v1 dispatch
  // stays byte-identical and adds no new I/O.
  const scenarioIdsForV2Guard = (task.scenarios || []).map((s) => s.id)
  if (hasV2Signal({ progressText: progressBeforeReconcile, scenarioIds: scenarioIdsForV2Guard })) {
    const manifestForV2Guard = await readJson(join(opts.runDir, 'coverage_execution_manifest.json'), null).catch(() => null)
    assertV2ManifestPresence({
      progressText: progressBeforeReconcile,
      scenarioIds: scenarioIdsForV2Guard,
      manifest: manifestForV2Guard,
      hint: `runDir=${opts.runDir}`,
    })
  }

  if (progressBeforeReconcile !== null) {
    const { reconcileProgress } = await import('../progress-tracking/progressReconciler.mjs')
    await reconcileProgress(opts.runDir)
  }
  const testProgressText = await readProgressTextOrNull(opts.runDir)
  const hasProgress = testProgressText !== null
  const hasStructuredScenarios = /(?:^|\n)## Scenarios\s*(?:\n|$)/.test(testProgressText || '')
  const hasResultFiles = await hasAnyScenarioResult(opts.runDir)

  // Task 7 / Fix A1 (Task 2): the frozen manifest, when present, drives typed-dependency
  // eligibility + artifact-ready emission + failure-triggered expansion below, AND (Task 2)
  // the v2 manifest-driven materialization of the rebuilt scenarios array just below.
  // `null` for every v1 run (no coverage_execution_manifest.json) — every v2 branch this
  // introduces is gated behind `coverageManifest` being truthy, so v1 dispatch is
  // byte-for-byte unchanged. Read once, up-front, so both use sites see the same value.
  const coverageManifest = await readJson(join(opts.runDir, 'coverage_execution_manifest.json'), null)

  if (!hasProgress) {
    if (task.scenarios.length === 0 && !hasResultFiles) {
      throw new Error(
        'test_progress.md is missing — Stage 3 (qa-test-planner) must complete before Stage 6 can dispatch scenarios.',
      )
    }
    console.error('LEGACY_RESUME_NO_TEST_PROGRESS\n  Continuing from task.json scenario state. New scenarios cannot be added.')
  }

  let scenarios
  let updatedTask = task
  if (hasProgress) {
    const parsed = parseTestProgress(testProgressText)
    // Workstream A (#1): a v2 unit carries `checks`/`setup_steps`, never `steps` (only
    // the v1 branch sets `steps`, and it never sets `checks`/`setup_steps`). The shared
    // partition treats a unit as executable if it carries steps (v1), checks (v2) OR
    // setup_steps (v2 setup-only) — the last term closes the silent-drop where a
    // setup-only v2 unit (steps=[] & checks=[]) fell out of dispatch. v1 documents are
    // byte-identical. Any non-skipped unit with none of the three lands in `empty` and
    // is announced loudly below, so a silent "execution complete" can never recur.
    const { executable, empty: nonExecutableUnits } = partitionExecutableScenarios(parsed.scenarios)
    if (nonExecutableUnits.length > 0) {
      console.error(
        `DISPATCH_EMPTY_UNITS_EXCLUDED\n  ${nonExecutableUnits.length} non-skipped unit(s) carry no steps, checks, or setup_steps and cannot be dispatched: `
        + nonExecutableUnits.map(s => s.id).join(', '),
      )
    }
    scenarios = executable.map(s => ({ ...s, testable: true }))
    const reconciled = reconcileScenariosWithTask(scenarios, task.scenarios || [])
    const taskById = new Map((task.scenarios || []).map(s => [s.id, s]))
    // Regression fix (executed re-review of 941dd735+b5c9cff5): this literal used to omit
    // `status_reason` entirely, so a scheduling-blocked unit (DEPENDENCY_UNMET/SETUP_BLOCKED
    // — see unitScheduling.mjs's isSchedulingBlocked/SCHEDULING_BLOCK_CODES) with no result.json silently
    // lost its structured reason on every resume that reaches this branch (any v2 run,
    // sharded or monolith). Once dropped, isSchedulingBlocked no longer recognized the
    // unit, statusForScheduling reported the literal terminal 'blocked', and a later resume
    // could never re-select it — the reopened round re-completed the stage dispatching
    // nothing, and persistBlockedReasons never got a chance to re-add the lost reason
    // (nothing re-evaluates a unit selectEligibleUnits never even sees as a candidate).
    //
    // Carried forward the same conditional way steps_pass/lessons_captured/screenshots
    // already are — only for a unit this rebuild still finds terminal (`isTerminal`) whose
    // PRIOR round's entry was itself scheduling-blocked (`isSchedulingBlocked(existing)`).
    // Guarded by `!hasOwnResult` (a real result.json on disk for this unit) so a unit that
    // actually dispatched and produced a result never carries a stale reason forward — its
    // status_reason (if any) re-derives from the result each round via the consume-loop's
    // own `updateScenarioStatus` call further down, unchanged.
    const rebuiltScenarios = await Promise.all(reconciled.map(async s => {
      const mappedStatus = s.status === 'pending' || s.status === 'in_progress' ? 'pending' : s.status
      const existing = taskById.get(s.id)
      const isTerminal = existing && mappedStatus !== 'pending'
      const hasOwnResult = await fileExists(unitResultPath(scenarioContainerDir(opts.runDir, s.id)))
      const carriesSchedulingBlockReason = isTerminal && !hasOwnResult && isSchedulingBlocked(existing)
      return {
        id: s.id,
        title: s.title,
        priority: s.priority,
        status: mappedStatus,
        steps_total: (s.steps || []).length,
        steps_pass: isTerminal ? (existing.steps_pass ?? 0) : 0,
        lessons_captured: isTerminal ? (existing.lessons_captured ?? 0) : 0,
        screenshots: isTerminal ? (existing.screenshots ?? []) : [],
        ...(carriesSchedulingBlockReason ? { status_reason: existing.status_reason } : {}),
      }
    }))

    // Fix A1 (Task 2): v1 (coverageManifest === null) stays byte-identical —
    // `updatedTask.scenarios` is exactly `rebuiltScenarios`, same as before this fix.
    // v2 (frozen manifest present) routes rebuiltScenarios through materializeAndQuarantine
    // (review follow-up, Task 2 — shared materialize+quarantine I/O helper) so a browser
    // unit the just-parsed markdown dropped (truncated/corrupted test_progress.md, or a
    // stale resume — the BCIN-8337 244-vs-190 shape) is restored instead of silently
    // vanishing from task.scenarios, matching the freeze-time identity contract
    // (manifestGeneration.mjs's generateCoverageExecutionManifest). Extras (an id the manifest does not
    // own) are quarantined rather than dropped in place.
    //
    // Skipped-unit seeding fidelity (review follow-up, Task 2): `knownStatuses` carries
    // every RAW pre-partition parsed status (id -> status), consulted ONLY when seeding a
    // unit missing from rebuiltScenarios. A v2 unit whose raw status was 'skipped' (and
    // is therefore excluded from `executable`/`rebuiltScenarios` by
    // partitionExecutableScenarios) seeds with its true 'skipped' status instead of being
    // mislabeled 'pending'.
    //
    // v2 ONLY. The projection is defined over the manifest's `kind: 'browser'`
    // execution units; a coverage-contract v3 manifest names its units by campaign
    // and carries no such kind, so materializing a v3 manifest yields ZERO units and
    // silently wipes the v3 projection that runTestPlan just seeded
    // (projectV3Scenarios). v3 owns its own unit identity through v3ExecutionRuntime,
    // so it must pass through untouched.
    if (coverageManifest?.coverage_contract_version === 3) {
      // v3 owns its own unit identity (projectV3Scenarios seeds task.scenarios at
      // test_plan; v3ExecutionRuntime maintains them from the unit journal). It has no
      // test_progress.md to re-parse and no `kind: 'browser'` units to project, so BOTH
      // arms below would rebuild it to zero and silently erase the v3 projection —
      // observed as "non-terminal units but none are runnable" at execution. Pass through.
      updatedTask = task
    } else if (coverageManifest) {
      const knownStatuses = new Map((parsed.scenarios || []).map((s) => [s.id, s.status]))
      const materialized = await materializeAndQuarantine({
        runDir: opts.runDir, manifest: coverageManifest, scenarios: rebuiltScenarios, knownStatuses,
      })
      updatedTask = { ...task, scenarios: materialized.scenarios }
    } else {
      updatedTask = { ...task, scenarios: rebuiltScenarios }
    }
  } else {
    scenarios = (task.scenarios || []).map(s => ({ ...s, testable: true, steps: s.steps || [] }))
  }

  const envInfo = await readJson(join(opts.runDir, 'context', 'environment.json'), {})

  // Consume any completed scenario results (from prior subagent runs).
  // The progress reconciler above has already projected every on-disk result into
  // structured v1/v2 progress. This loop still folds result detail into task.json,
  // emits scenario_end, and supports the pre-structured append-log format.
  //
  // Perf: resolveProgressPath (and the readProgress it wraps) resolves the run's
  // progress-artifact FORMAT/legacyPath — invariant for the whole run, never a
  // function of which scenario is being consumed. Hoisted out of the loop below
  // (was previously called once per scenario): on a legacy run that was a full
  // monolith read+parse per scenario; on a sharded run it re-ran the entire
  // validateCanonicalProgress (every shard read + every unit re-render + edit-policy
  // diff) per scenario — O(n²) in unit count for an n-unit run. Computed once and
  // reused below; legacy v1 monolith reads inside the loop remain per-scenario
  // because they depend on that scenario's own just-written content. Named
  // distinctly from the unrelated,
  // later `resolveProgressPath` call after the loop (Task 17 site) to avoid any
  // confusion between the two independent resolutions.
  const consumeLoopProgressPath = await resolveProgressPath(opts.runDir)
  for (const scenario of updatedTask.scenarios) {
    const containerDir = scenarioContainerDir(opts.runDir, scenario.id)
    const resultPath = unitResultPath(containerDir)
    const result = await readJson(resultPath, null)
    if (!result) continue

    // Post-dispatch verification: read scenarios/<id>/meta.json for silent-fallback usage.
    // The orchestrator writes meta.json via the write-meta subcommand (atomicUnitCommit).
    // If absent (pre-commit run), skip gracefully — no false positive.
    const metaPath = unitMetaPath(containerDir)
    const meta = await readJson(metaPath, null)
    const fallbackUsed = !!meta?.fallback_used
    const allowFallback = process.env.ALLOW_FALLBACK === '1'
    const degraded = fallbackUsed && !allowFallback
    // D2: a missing / off-enum result.status must resolve to 'blocked', never silently 'pass'.
    // 'degraded' is derived from meta (not result.status) and takes precedence.
    const { status: normalizedStatus, reason: statusReason } = resolveScenarioStatus(result.status)
    const resolvedStatus = degraded ? 'degraded' : normalizedStatus

    if (degraded) {
      console.error(
        `SCENARIO_DEGRADED\n  scenario_id: ${scenario.id}\n  reason: named_agent_fallback` +
        `\n  expected_agent: ${meta?.agent_name ?? 'qa-scenario-executor'}` +
        `\n  actual_runtime: ${meta?.agent_runtime ?? 'general-purpose'}` +
        `\nRecovery: Check .claude/agents/qa-scenario-executor.agent.md model field.` +
        `\nSet ALLOW_FALLBACK=1 to run with the fallback anyway.`
      )
    }

    // Fix A1 (Task 2): a v2 run passes the frozen manifest through so an id outside its
    // browser-unit set is rejected loudly (UNIT_NOT_IN_MANIFEST) rather than silently
    // no-op'ing — a defensive backstop, since `scenario` here is always drawn from
    // `updatedTask.scenarios`, which materializeAndQuarantine (above) already confines to
    // known manifest units for v2. v1 (coverageManifest === null) passes no manifest and
    // is byte-identical to before this fix.
    updatedTask = updateScenarioStatus(updatedTask, scenario.id, resolvedStatus, {
      steps_pass: result.steps_pass || 0,
      lessons_captured: (result.lessons || []).length,
      knowledge_required: result.knowledge_required || '',
      lessons: result.lessons || [],
      screenshots: result.screenshots || [],
      observations: result.observations || [],
      ...(statusReason && !degraded ? { status_reason: statusReason } : {}),
    }, coverageManifest ? { manifest: coverageManifest } : {})

    await appendScenarioEndEvent(opts.runDir, {
      stage: 'execution',
      attempt: 1,
      scenario_id: scenario.id,
      status: resolvedStatus,
      ...(statusReason && !degraded ? { status_reason: statusReason } : {}),
      timestamp: nowIso(),
    })

    await debugAppend(opts.runDir, formatDebugEntry(nowIso(), 'execution:result', {
      scenarioId: scenario.id,
      status: resolvedStatus,
      lessonCount: (result.lessons || []).length,
      fallback_used: fallbackUsed,
    }))

    if (await fileExists(consumeLoopProgressPath) && !hasStructuredScenarios) {
      await updateProgressFile(consumeLoopProgressPath, {
        id: scenario.id,
        title: scenario.title,
        priority: scenario.priority,
        status: resolvedStatus,
        steps: result.steps || [],
        observations: result.observations || [],
        notes: result.notes || '',
      })
    }

    // Structured v2 progress was reconciled once, from result.json ground truth,
    // before this loop. Keep the legacy v1 in-place path here; generic pre-structured
    // logs were handled by updateProgressFile just above.
    if (await fileExists(consumeLoopProgressPath) && !coverageManifest) {
      const {
        updateScenarioStepBoxes, updateScenarioStatus: updateProgressStatus,
        updateStatusSummary, UNIT_STATUS_LABEL,
      } = await import('../progress-tracking/progressMdWriter.mjs')
      const { resultComponentReason, statusText } = await import('../progress-tracking/progressGroundTruth.mjs')
      const { assembledText: progressMd } = await readProgress(opts.runDir)
      const statusUpdated = updateProgressStatus(
        progressMd, scenario.id,
        statusText(UNIT_STATUS_LABEL[resolvedStatus], resultComponentReason(result)),
      )
      const ticked = updateScenarioStepBoxes(statusUpdated, scenario.id, {
        status: resolvedStatus,
        stepsTotal: result.steps_total ?? scenario.steps_total ?? 0,
        stepsPass: result.steps_pass ?? 0,
      })

      // Recompute Status Summary from the live scenarios array (post-update).
      const counts = updatedTask.scenarios.reduce((acc, s) => {
        const k = ['pass', 'fail', 'blocked'].includes(s.status) ? s.status
                : s.status === 'pending' ? 'pending'
                : 'pending'
        acc[k] = (acc[k] || 0) + 1
        return acc
      }, { pass: 0, fail: 0, blocked: 0, pending: 0 })
      await writeLegacyProgress(opts.runDir, updateStatusSummary(ticked, {
        total: updatedTask.scenarios.length,
        completed: counts.pass,
        failed: counts.fail,
        blocked: counts.blocked,
        pending: counts.pending,
      }))
    }

    // Task 7 (coverage-contract v2): typed-dependency side effects for this unit's
    // just-processed result — no-op entirely for v1 runs (coverageManifest is null).
    if (coverageManifest) {
      await applyV2SchedulerSideEffects({
        runDir: opts.runDir, manifest: coverageManifest, containerDir,
        unitId: scenario.id, resolvedStatus,
      })
    }
  }

  const completedScenariosSoFar = updatedTask.scenarios.filter(
    s => s.status !== 'pending' && s.status !== 'error',
  ).length
  if (completedScenariosSoFar > 0) {
    // Count resumes by scenario_start events (one per REAL dispatch). Since #374 these are
    // written only by the orchestrator's mark-scenario-dispatched — the same call that
    // writes the spawn event — so this counts actual subagent dispatches, not manifest
    // emissions. A run that only ever rebuilt manifests correctly reports 0.
    const events = await readEvents(opts.runDir)
    const resumeCount = events.filter(e => e.kind === 'scenario_start' && e.stage === 'execution').length
    await appendProgressEvent(opts.runDir, {
      stage: 'execution',
      attempt: 1,
      resume_count: resumeCount,
      timestamp: nowIso(),
    })
  }

  // 3C: If prompt-on-missing-findings is enabled, check for zero-finding scenarios
  if (process.env.QA_BROWSER_PROMPT_ON_MISSING_FINDINGS === '1') {
    const zeroFindingScenario = await findJustCompletedZeroFindingsScenario(updatedTask, opts.runDir)
    if (zeroFindingScenario) {
      const fpManifest = {
        type: 'findings_prompt',
        scope: 'scenario',
        scenario_id: zeroFindingScenario.id,
        findings_count: 0,
        result_path: unitResultPath(scenarioContainerDir(opts.runDir, zeroFindingScenario.id)),
      }
      const fpManifestPath = join(opts.runDir, `spawn_manifest_findings_prompt_${zeroFindingScenario.id}.json`)
      await writeJson(fpManifestPath, fpManifest)
      await saveState({ ...state, task: updatedTask, run })
      throw spawnSignal(fpManifestPath)
    }
  }

  const { task: stagedTask, run: stagedRun } = await beginStageWithEvent(updatedTask, run, 'execution', { runDir: opts.runDir })

  // ---- Stage 6 scenario selection: serial single OR parallel lane batch (default 5) ----
  const { testable: allTestable } = buildExecutionPlan(scenarios)
  const requestedTestable = opts.scenarioFilter
    ? filterByIds(allTestable, opts.scenarioFilter)
    : allTestable

  // QA_BROWSER_LANES (default 5) drives fan-out; QA_BROWSER_PARALLEL=false forces serial.
  const laneCount = resolveLaneCount(process.env)
  // The deps/setup eligibility inputs (events, statusById, dependencyViewFor, setup-block
  // journal reads, evaluate) are built once by buildEligibilityInputs (above) — the SAME
  // construction the resume-reopen probe at the top of this function already used to
  // decide whether to even fall through to here (review finding #1).
  const {
    generationFor, statusById, evaluate,
  } = await buildEligibilityInputs({ task: stagedTask, runDir: opts.runDir, coverageManifest })
  const scopeHasPending = requestedTestable.some(
    (scenario) => ['pending', 'error'].includes(statusById.get(scenario.id)),
  )
  let testable = opts.scenarioFilter && scopeHasPending ? requestedTestable : allTestable
  if (opts.scenarioFilter && !scopeHasPending) {
    console.log('[execution] requested scenario scope is terminal; resuming with the next pending batch')
  }

  // selectEligibleUnits (coverage-contract/eligibility.mjs) never stops scanning early
  // when nothing has been selected yet (its cutoff is `selected.length >= limit`, and
  // that never trips at 0) — so whenever `selected` comes back empty, `blockedByUnit`
  // already carries every candidate's reason, not just a prefix. That is exactly the
  // "evaluate ALL remaining pending candidates" Task 5 asks for, with no second pass.
  const selectFrom = (candidates) =>
    selectEligibleUnits({ candidates, evaluate, limit: laneCount > 1 ? laneCount : 1 })

  let selectResult = selectFrom(testable)
  let selected = selectResult.selected
  if (selected.length === 0 && opts.scenarioFilter && testable !== allTestable) {
    console.log('[execution] requested scenario scope has no runnable units; resuming with the next pending batch')
    testable = allTestable
    selectResult = selectFrom(testable)
    selected = selectResult.selected
  }

  if (selected.length === 0) {
    // Fix A2 (Task 5): persist WHY every remaining pending unit didn't run — into
    // task.scenarios and (v2) the sharded progress store — BEFORE completing the stage,
    // so a later resume or the final report can read machine-readable reasons instead of
    // re-deriving "no result.json produced" from nothing.
    const taskWithBlockedReasons = await persistBlockedReasons({
      task: stagedTask, runDir: opts.runDir, blocked: selectResult.blocked, coverageManifest,
    })
    // Plan-D end-of-run wiring: if the persistence probe ran, persist the prefix-scoped
    // scratch GC commands for the live orchestrator to execute. Idempotent + prefix-scoped
    // (can never touch lane sessions or the canonical object). No-op when the probe was off.
    const gc = planEndOfRunScratchGc({ runDir: opts.runDir, preflight: run.preflight })
    if (gc.emit) {
      await writeJson(join(opts.runDir, 'scratch_gc.json'), { generated_at: nowIso(), commands: gc.commands })
      await debugAppend(opts.runDir, formatDebugEntry(nowIso(), 'execution:scratch-gc', { commandCount: gc.commands.length }))
    }
    const { task: completedTask, run: completedRun } = await finishStageWithEvent(taskWithBlockedReasons, stagedRun, 'execution', { runDir: opts.runDir })
    return { ...state, task: completedTask, run: completedRun }
  }

  // Fix A2 (Task 5) re-entry: a unit about to dispatch this round may still carry a
  // PRIOR round's scheduling-blocked status (a run whose progress store already rebuilt
  // task.scenarios fresh this resume — see the `hasProgress` branch above — has nothing
  // left to clear here; this is a no-op for that case). Clear the stale 'blocked' status
  // and its structured status_reason now rather than let them linger under a unit that
  // is, this very round, actually being dispatched.
  const dispatchTask = selected.reduce((acc, s) => {
    const current = (acc.scenarios || []).find((sc) => sc.id === s.id)
    if (!current || !isSchedulingBlocked(current)) return acc
    return updateScenarioStatus(acc, s.id, 'pending', { status_reason: undefined },
      coverageManifest ? { manifest: coverageManifest } : {})
  }, stagedTask)

  const strategyTestRunDir = run.strategy_test_run_dir
  if (!strategyTestRunDir) throw new Error('runExecution: run.strategy_test_run_dir is missing — Stage 1 must complete first')

  // Plan-D wiring: populate the Phase-2 prompt opts from the run-dir invariants.json (QPO
  // contract) + the run's live preflight/capture signals. All default OFF when their signal
  // is absent → the prompt is byte-identical to the pre-Plan-D `{ strategyTestRunDir }` call.
  // A MISSING invariants.json is the normal default-off case (→ null); a PRESENT-but-corrupt
  // file must fail loudly with the path, not as a bare SyntaxError mid-stage.
  const invariantsPath = join(opts.runDir, 'invariants.json')
  let invariantsDoc = null
  try {
    invariantsDoc = await readJson(invariantsPath, null)
  } catch (err) {
    throw new Error(`runExecution: invariants.json present but invalid JSON (${invariantsPath}): ${err.message}`)
  }
  // Shape guard: the QPO contract is an array or { invariants: [...] }. A present-but-malformed
  // shape must fail loudly here (with the path), not silently disable the oracle downstream.
  if (invariantsDoc != null && !Array.isArray(invariantsDoc) && !Array.isArray(invariantsDoc.invariants)
      && invariantsDoc.invariants != null) {
    throw new Error(`runExecution: invariants.json has an invalid shape (${invariantsPath}): expected an array or { invariants: [...] }`)
  }

  // Init progress file if it does not exist (independent of which scenarios dispatch this round).
  // Task 17 obligation 1 (inverted-guard fix): `progressPath` is undefined
  // exactly when readProgress succeeded with the sharded (canonical) format
  // — resolveProgressPath's own doc comment — which is the COMMON case for
  // any v2 run by the time Stage 6 runs (progressPlanningStage's Stage 3
  // always calls initializeProgressStore first). Without the `progressPath &&`
  // guard, `fileExists(undefined)` silently resolves false and this block used
  // to call `initProgressFile(undefined, ...)` on EVERY canonical run — a raw
  // TypeError, not a domain error. A canonical run's progress store is never
  // (re)created here: initialization is the planning stage's job, and the
  // single-writer repository (mutateProgressUnit) is the only sanctioned
  // mutator once it exists — this block stays a legacy-only no-op for it.
  const progressPath = await resolveProgressPath(opts.runDir)
  if (progressPath && !(await fileExists(progressPath))) {
    const objectsToCreate = await readObjectsManifest(opts.runDir)
    const standaloneFiles = (objectsToCreate?.standalone_files || []).map(f => ({
      object_name: f.name,
      file_extension: f.name.includes('.') ? '.' + f.name.split('.').pop() : '',
      ready: isObjectEntryReady(f),
    }))
    const platformObjects = (objectsToCreate?.strategy_objects || []).map(o => ({
      object_name: o.name,
      object_type: o.object_type,
      ready: isObjectEntryReady(o),
      save_location: o.target_location,
    }))
    const dependencyType = standaloneFiles.length > 0 && platformObjects.length > 0
      ? 'files_and_objects'
      : standaloneFiles.length > 0 ? 'files_only'
      : platformObjects.length > 0 ? 'objects_only'
      : 'none'

    await initProgressFile(progressPath, {
      envInfo,
      issueKey: task.run_id,
      dependencyType,
      prerequisites: { standalone: standaloneFiles, platform: platformObjects },
      scenarios,
    })
  }

  // NOTE: run.preflight / run.capture are populated by the LIVE preflight + capture-capability
  // steps, deferred to a live-agent session (SKILL.md / SKIPPED.md). Until then they are absent
  // → every Phase-2 feature is OFF. Build one prompt per dispatched scenario.
  //
  // Task 3 (checklist 3, A8): load the exec_briefing.md template ONCE per stage invocation
  // (not per unit) — loadExecBriefing() is a real file read, and every dispatched unit this
  // round splices in the exact same template text, only the substituted scratchDir differs.
  const briefingText = loadExecBriefing()

  // Task 6 (checklist 3, A5/A8): prompt/scratch/lane assembly itself now lives in
  // buildExecutionRequests (shared with prep-batch, prepBatch.mjs) — this stage keeps only
  // the pieces that are its own: deciding effectiveLanes/laneSessions (a scheduling decision
  // tied to THIS dispatch round), building the spawn_manifest_* artifact, and the debug log.
  let manifest
  let manifestPath
  if (laneCount > 1) {
    // Parallel: round-robin the batch across per-lane sessions; each (re)dispatch is fenced into
    // its own attempts/<gen>/ container (Plan-B). The orchestrator runs the Stage-5.5 lane
    // preflight (lane_sessions / lane_count) and commits each unit with --parallel true.
    // Provision only as many lanes as there are scenarios in this batch — a partial final batch
    // must not make the preflight open idle browsers.
    const effectiveLanes = Math.min(laneCount, selected.length)
    const laneSessions = laneSessionNames(opts.runDir, effectiveLanes)
    // Task 3 (checklist 3, A8): buildExecutionRequests creates every dispatched request's
    // scratch dir BEFORE returning, so it already exists by the time the executor reads the
    // briefing's "It already exists" claim — never lazily created by the executor itself.
    const { entries } = await buildExecutionRequests({ run }, {
      runDir: opts.runDir, envInfo, invariantsDoc, briefingText, selected, generationFor,
      parallel: true, laneSessions,
    })
    manifest = buildScenarioBatchManifest(opts.runDir, entries, { laneCount: effectiveLanes, laneSessions })
    manifestPath = join(opts.runDir, 'spawn_manifest_exec_batch.json')
    await debugAppend(opts.runDir, formatDebugEntry(nowIso(), 'execution:select-batch', {
      scenarioIds: selected.map((s) => s.id),
      laneCount: effectiveLanes,
      requestedLanes: laneCount,
      laneSessions,
    }))
  } else {
    // Serial: single-request, canonical container + shared session (byte-identical legacy path).
    // Task 3 (checklist 3, A8): same scratch-dir creation as the parallel branch above —
    // before the manifest is written, so it exists once the executor reads its prompt.
    const { entries } = await buildExecutionRequests({ run }, {
      runDir: opts.runDir, envInfo, invariantsDoc, briefingText, selected, generationFor,
      parallel: false,
    })
    const { scenario, prompt, promptOpts, generation } = entries[0]
    manifest = buildScenarioManifest(opts.runDir, scenario, prompt, { generation })
    manifestPath = join(opts.runDir, `spawn_manifest_exec_${scenario.id}.json`)
    await debugAppend(opts.runDir, formatDebugEntry(nowIso(), 'execution:select', {
      scenarioId: scenario.id,
      position: testable.indexOf(scenario) + 1,
      c3Enabled: promptOpts.c3Enabled,
      persistenceProbeEnabled: promptOpts.persistenceProbeEnabled,
      boundInvariants: promptOpts.boundInvariants.length,
    }))
  }
  // Fail before writing the manifest: every dispatched unit's prompt references these
  // credentials, so a missing one costs a lane, a browser and a login attempt per unit
  // to rediscover inside the subagent — and leaves lanes free to improvise instead.
  assertRequiredEnv(manifest, process.env)
  await writeJson(manifestPath, manifest)

  // #374: NO scenario_start is written here. Emitting a manifest is not a dispatch — the
  // orchestrator may rebuild one (resume, reconcile, lane repack) without ever spawning a
  // subagent, and charging the retry budget for that let a scenario exhaust its attempts
  // having never run. The attempt is booked by `mark-scenario-dispatched --attempt
  // <request.generation>` after the spawn actually happens; runStageMarkDispatched.mjs is
  // the sole writer of scenario_start.
  await saveState({ ...state, task: dispatchTask, run: stagedRun })
  throw spawnSignal(manifestPath)
}
