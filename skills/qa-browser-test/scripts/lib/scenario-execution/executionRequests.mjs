import { readExecutorHandoff } from '../execution-findings/resume.mjs'
import { readProgressOrNull } from '../progress-tracking/progressRead.mjs'
import { libraryEntryAccess, assertRequiredLibraryBatch } from '../browser-session/requiredLibraryScheduling.mjs'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { derivePhase2PromptOpts } from './phase2Wiring.mjs'
import { buildScenarioPrompt } from './scenarioRunner.mjs'
import { assignLanes } from '../browser-session/laneScheduler.mjs'
import { unitSessionName } from '../browser-session/sessionName.mjs'
import { attemptScratchDir } from '../unit-commit/unitContainer.mjs'
import { SESSION_OWNER_DIR } from '../browser-session/sessionOwnerDir.mjs'
import { resolveInstanceRequirement } from '../coverage-contract/instanceRequirement.mjs'
import { projectProducerAccounts } from '../coverage-contract/producerAccountProjection.mjs'
import { laneAccountsFromAuth } from '../coverage-contract/producerAccount.mjs'
import { readEvents } from '../unit-commit/eventsLogger.mjs'
import { readCommittedExecutionPolicy } from '../execution-control/policyRepository.mjs'

function consumeCompatRequirement(unit) {
  return unit?.consumer?.requirement
    ?? unit?.producer?.requirement
    ?? unit?.consume_compatibility?.requirement
    ?? null
}

function producerAccountFromUnit(unit) {
  return unit?.producer_account_username
    ?? unit?.producerAccount
    ?? unit?.producer?.accountUsername
    ?? unit?.consume_compatibility?.producer?.accountUsername
    ?? null
}

function producerLaneFromUnit(unit) {
  const lane = unit?.producer_lane ?? unit?.producerLane
  return Number.isInteger(lane) && lane >= 1 ? lane : null
}

function laneAccountsUsernamesOnly(laneAccounts) {
  if (!Array.isArray(laneAccounts)) return undefined
  return laneAccounts
    .map((row) => ({ lane: row.lane, username: row.username ?? row.user }))
    .filter((row) => typeof row.username === 'string' && row.username.trim() !== '')
}

function affinitySpec(unit) {
  if (resolveInstanceRequirement(unit) !== 'retained_live_instance'
      && consumeCompatRequirement(unit) !== 'retained_live_instance') return null
  return {
    requirement: 'retained_live_instance',
    producerAccount: producerAccountFromUnit(unit),
    producerLane: producerLaneFromUnit(unit),
  }
}

function affinityContextFromSelected(selected, laneAccounts) {
  const affinity = Object.fromEntries((selected || []).flatMap((unit) => {
    const spec = affinitySpec(unit)
    return spec ? [[unit.id, spec]] : []
  }))
  const accounts = laneAccountsUsernamesOnly(laneAccounts)
  return { affinity, ...(accounts ? { laneAccounts: accounts } : {}) }
}

async function projectedSelection(runDir, selected, coverageManifest, eventsOpt, laneAccounts) {
  const events = eventsOpt ?? await readEvents(runDir)
  const accounts = laneAccounts
    ?? laneAccountsFromAuth(await readJson(join(runDir, 'lane_auth.json'), null))
  return { selected: projectProducerAccounts(selected, coverageManifest, events), laneAccounts: accounts }
}

export async function persistExecutionScenarioSidecars(entries) {
  await Promise.all(entries.map((entry) => mkdir(entry.scratchDir, { recursive: true })))
  await Promise.all(entries.map((entry) => writeJsonAtomic(
    join(entry.scratchDir, 'dispatched_scenario.json'), entry.scenario,
  )))
  await Promise.all(entries.map((entry) => entry.scenario.proven_absence_projection
    ? writeJsonAtomic(
        join(entry.scratchDir, 'proven_absence_projection.json'),
        entry.scenario.proven_absence_projection,
      )
    : null))
}

// Task 6 (checklist 3, A5/A8): the ONE shared prompt/scratch/lane assembly path — extracted
// from runExecution's inline `buildEntry` + lane-assignment block so the execution stage AND
// prep-batch (prepBatch.mjs) build requests for already-`selected` (selectEligibleUnits)
// units identically. Everything upstream of `selected` (progress reconciliation, task/
// manifest materialization, the eligibility gate itself) stays each caller's own concern —
// buildEligibilityInputs (eligibilityInputs.mjs) is the shared piece for THAT half; this is the shared piece
// for prompt/scratch/lane.
//
// Generation-defaulting rule (unifies the C3.3 review finding): buildScenarioManifest
// normalizes a caller-supplied generation via `generation ?? 1` before deriving any path from
// it. This function's own `buildEntry` now applies the IDENTICAL `?? 1` before calling
// attemptScratchDir, so a caller whose `generationFor` ever yields undefined/null degrades to
// generation 1 (matching what the eventual manifest builder would stamp) instead of
// attemptScratchDir's assertGeneration throwing. Every REAL caller today (buildEligibilityInputs's
// generationFor = attemptCount(id) + 1) already guarantees a defined positive integer, so this
// default never actually fires for runExecution or prepBatch — it only forecloses the gap for
// whichever caller arrives next without that guarantee.
//
// `parallel` decides lane-session assignment ONLY (round-robin across `laneSessions` via
// assignLanes) — it is the caller's own "batch vs single" decision (runExecution's outer
// `laneCount > 1` branch), not re-derived here. `laneSessions` must already be sized to the
// lane count this round actually uses (laneSessionNames(runDir, effectiveLanes)); empty/
// ignored when `parallel` is false. Every entry's scratch dir is created (mkdir -p) before
// this function returns — the ONE place serial, parallel, and prep-batch agree a dispatched
// unit's scratch container exists before any prompt referencing it is handed out.
export async function buildExecutionRequests({ run }, opts) {
  const {
    runDir, envInfo, invariantsDoc, briefingText, selected, generationFor, parallel,
    laneSessions = [], laneSessionFor, coverageManifest, events: eventsOpt,
    sessionOwnerDir = SESSION_OWNER_DIR, laneAccounts,
  } = opts
  const strategyTestRunDir = run.strategy_test_run_dir
  if (!strategyTestRunDir) {
    throw new Error('buildExecutionRequests: run.strategy_test_run_dir is missing — Stage 1 must complete first')
  }
  const [progress, executionHandoff] = await Promise.all([readProgressOrNull(runDir), readExecutorHandoff({ runDir, selected })])
  const approvedSnapshot = progress?.checkpointPresentation ? (await readJson(join(runDir, 'task.json'), {})).user_plan_approved_snapshot_sha256 : null
  const currentById = new Map((progress?.parsed?.scenarios || []).map((s) => [s.id, s]))
  const committedControl = opts.executionControl ?? await readCommittedExecutionPolicy(runDir)

  const buildEntry = (selectedScenario, rawGeneration, laneSession) => {
    const scenario = progress?.checkpointPresentation ? { ...selectedScenario, ...currentById.get(selectedScenario.id), checkpoint_presentation_sha256: progress.checkpointPresentationSha256, checkpoint_snapshot_sha256: approvedSnapshot } : selectedScenario
    const generation = rawGeneration ?? 1
    const promptOpts = derivePhase2PromptOpts({
      scenario, strategyTestRunDir, invariants: invariantsDoc,
      capture: run.capture, probes: run.probes, coverageManifest,
    })
    const scratchDir = attemptScratchDir(runDir, 'scenario', scenario.id, generation)
    const access = libraryEntryAccess({ runDir, scenario, envInfo, coverageManifest,
      laneSession, validate: Boolean(laneSessionFor) })
    const promptSession = unitSessionName(runDir, access.laneSession)
    const prompt = buildScenarioPrompt(scenario, access.envInfo, '', envInfo.headless, runDir, {
      ...promptOpts, generation, scratchDir, briefingText, sessionName: promptSession, executionHandoff,
      checkpointPresentation: progress?.checkpointPresentation, coverageManifest,
      sessionOwnerDir, provenAbsenceProjection: scenario.proven_absence_projection,
      ...(committedControl ? { executionControl: {
        policy: committedControl.policy,
        attempt: { run_id: run.run_id ?? committedControl.policy.run_id ?? 'unknown',
          unit_id: scenario.id, kind: 'scenario', generation },
      } } : {}),
    })
    return { scenario, prompt, promptOpts, generation, laneSession: access.laneSession, promptSession, scratchDir, sessionOwnerDir }
  }

  // `laneSessionFor` overrides the round-robin with a per-unit lane the caller has already
  // frozen — dispatch-batch's stored `r.lane` (CRITICAL-1). It must exist as an override rather
  // than a re-derivation now that the lane is baked into the prompt text: re-round-robining a
  // PARTIAL replay assigns different lanes than prep did, which would both dispatch the unit on
  // the wrong lane and make its rebuilt prompt hash-mismatch prep's frozen `prompt_sha256`.
  const projected = await projectedSelection(runDir, selected, coverageManifest, eventsOpt, laneAccounts)
  const entries = await entriesForProjected({
    projected, parallel, laneSessionFor, laneSessions, generationFor, buildEntry,
  })
  return persistValidatedEntries(entries, envInfo, coverageManifest)
}

async function entriesForProjected({
  projected, parallel, laneSessionFor, laneSessions, generationFor, buildEntry,
}) {
  const assignments = (parallel && !laneSessionFor)
    ? assignLanes(
      projected.selected.map((s) => s.id),
      laneSessions.length,
      affinityContextFromSelected(projected.selected, projected.laneAccounts),
    )
    : []
  return projected.selected.map((scenario, i) => {
    const laneSession = laneSessionFor ? laneSessionFor(scenario.id, i)
      : parallel ? laneSessions[assignments[i].lane - 1] : undefined
    return buildEntry(scenario, generationFor(scenario.id), laneSession)
  })
}

async function persistValidatedEntries(entries, envInfo, coverageManifest) {
  assertRequiredLibraryBatch(entries.map((entry) => entry.scenario), envInfo, coverageManifest)
  await persistExecutionScenarioSidecars(entries)
  return { entries }
}
