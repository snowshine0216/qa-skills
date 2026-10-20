import { refreshTaskCredit, effectiveSetupJournal } from '../progress-tracking/checkpointCredit.mjs'
import { readProgressOrNull } from '../progress-tracking/progressRead.mjs'
import { join } from 'node:path'
import { MAX_SPAWN_ATTEMPTS } from '../pipeline/stageLimits.mjs'
import { statusForScheduling, buildDependencyView, isSchedulingBlocked } from './unitScheduling.mjs'
import { evaluateUnitEligibility, findBlockingSetupCheck } from './eligibility.mjs'
import { resolveRequirements, buildObjectEntryLookup } from './objectRequirements.mjs'
import { readObjectsManifest } from '../object-provisioning/objectsManifest.mjs'
import { readEvents } from '../unit-commit/eventsLogger.mjs'
import { unitCheckJournalPath, scenarioContainerDir } from '../unit-commit/unitContainer.mjs'
import { readJson } from '../../../../../lib/json-io.mjs'

// I/O: is EVERY v2 browser execution unit setup-blocked right now (checkJournal.
// isUnitBlockedBySetup)? Reads each unit's journal directly off disk — deliberately NOT
// scoped to units that already have a result.json this round, because a unit whose
// executor crashed mid-run (journaled a setup fail/blocked event via markCheckCli but
// never reached a final result.json) must still stop being offered further dispatch:
// "a setup failure genuinely blocks sibling checks in the same unit" (Task 6 watch-item —
// previously nothing but a CLI printer read isUnitBlockedBySetup). A v1 unit or a v2 unit
// with no journal yet defaults to an empty journal, i.e. not blocked.
//
// Review finding #1 on Task 4: this used to store a bare boolean per unit (isUnitBlockedBySetup's
// return value directly), so evaluateUnitEligibility's SETUP_BLOCKED reason could only ever
// name the unit, never WHICH check failed. Now resolves the actual blocking journal entry
// (eligibility.mjs's findBlockingSetupCheck — truthiness-equivalent to isUnitBlockedBySetup,
// so this widening changes no dispatch DECISION, only what gets reported) and stores
// `{ blocked: true, check_id, status }` for a blocked unit, `{ blocked: false }` otherwise.
export async function computeSetupBlockedUnits(runDir, manifest, context) {
  const current = context ?? await readProgressOrNull(runDir)
  const unitIds = (manifest.execution_units || []).filter((u) => u.kind === 'browser').map((u) => u.id)
  const blocked = new Map()
  for (const unitId of unitIds) {
    const journal = await readJson(unitCheckJournalPath(scenarioContainerDir(runDir, unitId)), [])
    const blockingCheck = findBlockingSetupCheck(effectiveSetupJournal(journal, manifest, current ?? {}))
    blocked.set(unitId, blockingCheck
      ? { blocked: true, check_id: blockingCheck.check_id, status: blockingCheck.status }
      : { blocked: false })
  }
  return blocked
}

// F1: matrix (sub-object-v1) runs enforce the chapter-ascending gate (spec §6, Phase D2);
// legacy runs gate on depends_on. Parse the matrix model once; both selection paths reuse it.
//
// Setup-blocking closes the OTHER Task 6 watch-item: a unit whose shared setup check
// journaled fail/blocked stops being offered further dispatch for its remaining checks,
// exactly like isUnitBlockedBySetup documents. computeSetupBlockedUnits reads every v2
// unit's journal directly (not just ones with a result.json this round), so a
// crashed-mid-run unit is caught too.
//
// Fix A2 (Task 4): serial and parallel share ONE eligibility predicate
// (coverage-contract/eligibility.mjs) instead of parallel gating on typed dependencies /
// setup-block / matrix chapter-gate while serial's bare `.find()` skipped all of it.
// Each selection mode only differs in how its `dependencyView` is projected — the
// pending/error, retry-cap, setup-block, and dependency checks themselves are evaluated
// identically for every candidate, serial or parallel.
//
// Task 7 (coverage-contract v2): a v2 run (coverageManifest present) ALWAYS uses typed-
// dependency eligibility instead of the legacy `depends_on`-pass-only gate — never only
// when `dependencies` happens to be non-empty. A v2 unit's own `depends_on` field (as
// parsed from test_progress.md's `**Depends on:**` line) is a descriptive STRING, not
// the array `.every()` expects; falling through to the legacy branch for a v2 unit with
// zero typed edges would crash on `.every is not a function`, not just under-gate.
// `isUnitEligible` already treats "no dependencies target this unit" as eligible, so
// this is a strict superset of the old behavior for v2, and byte-identical for v1
// (coverageManifest is null on every v1 run — no manifest file is ever generated).
//
// Matrix mode folds its chapter-gate boolean into a synthetic single-edge
// dependencyView so it flows through the SAME isUnitEligible/requires_pass composition
// as v1/v2 — a "producer" id that never appears in statusById is never satisfied. v1's
// `depends_on` array maps onto the identical requires_pass semantics scheduler.mjs
// already owns for typed dependencies — no logic duplication either way.
//
// Task 5 (fix A2, part 3): a unit this stage itself marked 'blocked' as a scheduling
// snapshot (see statusForScheduling) reports back as 'pending' here so it is
// re-evaluated fresh every resume instead of reading as permanently TERMINAL_STATE.
//
// Review finding #1 (blocked re-entry is inert in production): extracted so the
// resume-reopen probe (hasReopenableBlockedUnit, below) and the real selection flow
// inside runExecution share the IDENTICAL `evaluate` function — a hand-duplicated peek
// could drift from real dispatch and either never reopen (probe stricter than reality)
// or reopen every call without ever actually redispatching (probe looser than reality).
// Sharing one implementation makes that impossible by construction.
// Exported (Task 6, checklist 3, A5/A8): prep-batch (prepBatch.mjs) reuses this SAME
// construction — the one place events/statusById/dependencyViewFor/setup-block journal
// reads/evaluate get built — so its selection can never drift from runExecution's own.
// "REUSE it, never re-derive eligibility."
export async function buildEligibilityInputs({ task, runDir, coverageManifest }) {
  const progress = await readProgressOrNull(runDir)
  const currentScenarios = refreshTaskCredit(task, progress)
  const currentById = new Map(currentScenarios.map((s) => [s.id, s]))
  const eventsForRetry = await readEvents(runDir)
  const attemptCount = (id) => eventsForRetry.filter(
    (e) => e.kind === 'scenario_start' && e.stage === 'execution' && e.scenario_id === id,
  ).length
  // #374: the authoritative dispatch generation = prior REAL dispatches + 1. Attempts are
  // recorded by `mark-scenario-dispatched` (runStageMarkDispatched.mjs), the sole writer of
  // scenario_start. Emitting a manifest is NOT a dispatch and must never charge the budget —
  // it used to, so rebuilding a manifest could exhaust MAX_SPAWN_ATTEMPTS without the
  // scenario ever having run. Computed once here and threaded through the manifest builders.
  const generationFor = (id) => attemptCount(id) + 1
  const statusById = new Map(currentScenarios.map((s) => [s.id, statusForScheduling(s)]))
  const passedSet = new Set(currentScenarios.filter((s) => statusForScheduling(s) === 'pass').map((s) => s.id))

  const objectsManifestForGate = await readObjectsManifest(runDir)
  // never re-read per-candidate. `execution_units` (schema-2 only) is where a frozen
  // manifest MAY carry a per-unit `requires_object_components` passthrough (manifestBuilder.
  // mjs's own generation is untouched by this task); v1/matrix runs have no execution_units
  // at all, so `executionUnitsById` is simply empty and resolveRequirements falls through to
  // the scenario's own field (or `[]`, leaving the gate inert).
  const objectEntries = buildObjectEntryLookup(objectsManifestForGate)
  const executionUnitsById = new Map((coverageManifest?.execution_units || []).map((u) => [u.id, u]))
  let matrixModel = null
  let isScenarioUnblockedFn = null
  let matrixScenarios = null
  if (objectsManifestForGate) {
    const { isSubObjectV1, parseMatrix, scenariosFromMatrix, isScenarioUnblocked } = await import('../test-plan/subObjectV1.mjs')
    if (isSubObjectV1(objectsManifestForGate)) {
      matrixModel = parseMatrix(objectsManifestForGate)
      matrixScenarios = scenariosFromMatrix(matrixModel)
      isScenarioUnblockedFn = isScenarioUnblocked
    }
  }

  const setupBlockedByUnit = coverageManifest ? await computeSetupBlockedUnits(runDir, coverageManifest, progress) : new Map()

  const dependencyViewFor = (s) => {
    if (matrixModel) {
      const unblocked = isScenarioUnblockedFn(s, passedSet, matrixModel, matrixScenarios)
      // Sentinel producer id — NEVER a real unit id, by construction of both id grammars
      // in this codebase (v2: `<source>--<surface>--<mode>`; matrix: `c<chapter>p<page>-
      // <op>`, scenariosFromMatrix above). It exists only so the chapter-gate boolean can
      // flow through the same requires_pass/isUnitEligible composition as v1/v2 edges: a
      // producer id absent from statusById is never "passed". Must never collide with a
      // real unit-id grammar — do not reuse this literal string elsewhere.
      return { id: s.id, dependencies: unblocked ? [] : [{ from: 'matrix-chapter-gate', to: s.id, type: 'requires_pass' }] }
    }
    if (coverageManifest) return buildDependencyView(coverageManifest, s.id)
    return { id: s.id, dependencies: (s.depends_on || []).map((dep) => ({ from: dep, to: s.id, type: 'requires_pass' })) }
  }

  // Review finding #1 on Task 4: `setupBlockedByUnit` now maps to `{ blocked, check_id?,
  // status? }` (see computeSetupBlockedUnits) rather than a bare boolean — pass the whole
  // blocking-entry object through when blocked so evaluateUnitEligibility's SETUP_BLOCKED
  // reason can name the failing check, or `null` (falsy) otherwise/for v1.
  const evaluate = (s) => {
    const setupBlockEntry = coverageManifest ? setupBlockedByUnit.get(s.id) : null
    // Task 5 (checklist 2, fix A4): manifest wins over the scenario's own field when both
    // are present (resolveRequirements) — see the comment on executionUnitsById above.
    const requiresObjectComponents = resolveRequirements(s, executionUnitsById.get(s.id))
    return evaluateUnitEligibility({
      scenario: { ...s, credit_status: currentById.get(s.id)?.credit_status ?? s.credit_status },
      dependencyView: dependencyViewFor(s),
      statusById,
      events: eventsForRetry,
      setupBlocked: setupBlockEntry?.blocked ? setupBlockEntry : null,
      maxSpawnAttempts: MAX_SPAWN_ATTEMPTS,
      attemptCount: attemptCount(s.id),
      requiresObjectComponents,
      objectEntries,
    })
  }

  return { eventsForRetry, attemptCount, generationFor, statusById, evaluate }
}

// Review finding #1: a unit persisted 'blocked' with DEPENDENCY_UNMET/SETUP_BLOCKED must
// be able to redispatch via a real CLI invocation once its blocking condition clears —
// before this fix nothing ever reopened the execution stage once selectEligibleUnits
// found nothing eligible, so a blocked unit could only ever redispatch in a test that
// manually reset task.stages.execution.status (the resume tests this fix updates used to
// do exactly that). RETRY_EXHAUSTED never reopens here (the attempt cap is a hard stop,
// controller resolution #5 — attemptCount is sourced from events.jsonl, never from this
// status, so even a re-check would just re-block identically; excluding it up front
// avoids the wasted re-evaluation and never gives a caller the impression this stage
// would redispatch a retry-exhausted unit). Returns false — no I/O beyond the two
// manifest reads below — the instant there is nothing scheduling-blocked-and-reopenable
// to even consider, so the ordinary "already completed, nothing blocked" resume call
// remains a true no-op: task.json (and every other artifact) untouched, same as before
// this fix.
export async function hasReopenableBlockedUnit({ task, runDir }) {
  const current = await readProgressOrNull(runDir)
  const freshById = new Map((current?.parsed?.scenarios || []).map((s) => [s.id, s]))
  const reopenCandidates = (task.scenarios || []).map((s) => ({ ...s, credit_status: freshById.get(s.id)?.credit_status })).filter((s) =>
    s.credit_status === 'pending' || (isSchedulingBlocked(s) && s.status_reason.code !== 'RETRY_EXHAUSTED'))
  if (reopenCandidates.length === 0) return false
  const coverageManifest = await readJson(join(runDir, 'coverage_execution_manifest.json'), null)
  const { evaluate } = await buildEligibilityInputs({ task, runDir, coverageManifest })
  return reopenCandidates.some((s) => evaluate(s).eligible)
}
