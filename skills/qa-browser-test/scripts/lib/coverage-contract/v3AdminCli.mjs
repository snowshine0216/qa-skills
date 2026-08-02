// BCIN-8194 Phases 1b + 2a — the two explicit operator verbs that replace hand-editing a
// run's coverage-contract v3 artifacts.
//
//   waive-gate    <runDir> --gate <id> --reason <text> --approved-by <who>
//   reingest-unit <runDir> --unit-id <unit_id>
//
// Both bypass the task.json/run.json stage-handler machinery (like reconcile/prep-batch):
// they operate on one artifact each and never spend an attempt or reopen a stage.
//
// Before these existed, the only remedies were editing coverage_v3_gate_waiver.json's
// absent predecessor (there was none — the run simply could not complete) and hand-appending
// corrective events to coverage_v3_unit_journal.json, which is what BCIN-8194's operator had
// to do six times.

import { join } from 'node:path'
import { readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { addWaiver, readGateWaiver, writeGateWaiver } from './gateWaiver.mjs'
import { loadV3Runtime, ingestV3Results } from './v3ExecutionRuntime.mjs'
import { deriveUnitStatuses } from './statusAggregate.mjs'
import { appendUnitEvent, V3_TERMINAL_UNIT_STATUSES } from './checkJournal.mjs'
import { loadState, saveState, resetStage } from '../run-context/workflowState.mjs'
import { canonicalObjectsDirectory } from '../object-provisioning/objectsRecovery.mjs'
import { validateManualGateEvidence } from './manualGateEvidence.mjs'

function fail(message) {
  const error = new Error(message)
  error.code = 'CLI_USAGE'
  throw error
}

export async function runWaiveGateCli(opts) {
  if (!opts.gate) fail('waive-gate: --gate <id> is required')
  if (!opts.reason) fail('waive-gate: --reason <text> is required — a waiver must say why')
  if (!opts.approvedBy) fail('waive-gate: --approved-by <who> is required — a waiver must name a human')

  // addWaiver validates the gate id (loudly, at this boundary) and refuses a blank
  // reason/approver before anything is written.
  const next = addWaiver(await readGateWaiver(opts.runDir), {
    gate: opts.gate, reason: opts.reason, approved_by: opts.approvedBy,
  })
  await writeGateWaiver(opts.runDir, next)
  process.stdout.write(`Waived gate ${opts.gate} (approved by ${opts.approvedBy}): ${opts.reason}\n`)
}

export async function runReingestUnitCli(opts) {
  if (!opts.unitId) fail('reingest-unit: --unit-id <unit_id> is required')

  const { runtime } = await loadUnitContext(opts, 'reingest-unit')
  const before = deriveUnitStatuses(runtime.view, runtime.document.events).get(opts.unitId)
  const next = await ingestV3Results(opts.runDir, runtime, { reingestUnitIds: [opts.unitId] })
  const after = deriveUnitStatuses(next.view, next.document.events).get(opts.unitId)
  process.stdout.write(`Re-ingested ${opts.unitId}: ${before ?? 'unknown'} -> ${after ?? 'unknown'}\n`)
}

// Shared by reingest-unit and record-manual-gate: load the frozen v3 runtime and prove the
// unit is really in it, so a typo can never create a phantom unit in the journal.
async function loadUnitContext(opts, verb) {
  const manifest = await readJson(join(opts.runDir, 'coverage_execution_manifest.json'), null)
  if (manifest?.coverage_contract_version !== 3) {
    fail(`${verb}: this run has no frozen coverage-contract v3 manifest`)
  }
  const runtime = await loadV3Runtime(opts.runDir, manifest)
  const unit = runtime.view.units.find((u) => u.unit_id === opts.unitId)
  if (!unit) fail(`${verb}: unknown unit "${opts.unitId}" — it is not in the frozen manifest`)
  return { runtime, unit, manifest }
}

/**
 * Close a `manual_required` gate with an attributed, off-browser verdict.
 *
 * `manual_required` is in V3_COMPLETION_BLOCKERS, so a run carrying one cannot finalize —
 * v3ExecutionDispatch says so explicitly ("record the manual gate result before completion")
 * and, until this verb, nothing could. BCIN-8194's nine mobile units reached that state only
 * because the route was WRONG (they were mislabelled browser and simply never dispatched);
 * with the route fixed upstream they land here honestly, and this is how they leave.
 *
 * Deliberately NOT reingest-unit: that verb re-reads a unit's own `result.json`, which is
 * what a browser executor writes. A manual gate has no executor and no result.json — its
 * evidence is a human saying what they did off-browser. Conflating them would let any unit
 * be hand-passed while looking like a normal execution result.
 */
export async function runRecordManualGateCli(opts) {
  if (!opts.unitId) fail('record-manual-gate: --unit-id <unit_id> is required')
  if (!V3_TERMINAL_UNIT_STATUSES.includes(opts.verdict)) {
    fail(`record-manual-gate: --verdict must be one of ${V3_TERMINAL_UNIT_STATUSES.join('/')} — a gate closes on a terminal verdict`)
  }
  if (!opts.reason) fail('record-manual-gate: --reason <text> is required — a gate result must say what was observed')
  if (!opts.approvedBy) fail('record-manual-gate: --approved-by <who> is required — a gate result must name a human')

  const { runtime, unit, manifest } = await loadUnitContext(opts, 'record-manual-gate')
  const before = deriveUnitStatuses(runtime.view, runtime.document.events).get(opts.unitId)
  // The gate is a property of the UNIT, read from the frozen manifest — not of its current
  // status. Gating on the current status instead would make the first record legal and every
  // correction illegal, since the unit is no longer `manual_required` once it has one. The
  // journal is append-only last-event-wins precisely so a verdict can be revised.
  if (unit.initial_status !== 'manual_required') {
    fail(
      `record-manual-gate: unit "${opts.unitId}" is "${before ?? 'unknown'}", not "manual_required" — `
      + `this verb closes gates, not ordinary units. Use reingest-unit to land a corrected result.json.`,
    )
  }
  const gate = (manifest.manual_gates ?? []).find((candidate) => candidate?.campaign_id === unit.campaign_id)
  const typedEvidence = await validateManualGateEvidence({
    runDir: opts.runDir, gate, evidenceFile: opts.evidenceFile, verdict: opts.verdict,
    requireTyped: manifest.execution_contract_schema_version >= 3,
  })

  const events = appendUnitEvent(runtime.document.events, {
    unit_id: opts.unitId,
    status: opts.verdict,
    reason: 'manual-gate',
    // attempt 0, like a derived event: no execution attempt of this unit happened in this
    // harness, so a real result the unit later produces legitimately supersedes this.
    attempt: 0,
    evidence: {
      observed: opts.reason,
      approved_by: opts.approvedBy,
      route: unit.route ?? null,
      surface: unit.surface ?? null,
      evidence_file: typedEvidence?.evidenceFile ?? null,
      submission: typedEvidence?.submission ?? null,
      artifacts: typedEvidence?.artifacts ?? [],
    },
  })
  await writeJsonAtomic(join(opts.runDir, 'coverage_v3_unit_journal.json'), { ...runtime.document, events })
  process.stdout.write(
    `Recorded manual gate for ${opts.unitId}: ${before} -> ${opts.verdict} (approved by ${opts.approvedBy})\n`,
  )
}

export async function runResetDependencyClassificationCli(opts) {
  const { taskPath, runPath, task, run } = await loadState(opts.runDir)
  const resetTask = resetStage(task, 'dependency_classification')
  await saveState({ taskPath, runPath, task: resetTask, run })
  // Task 9 Fix A / brief finding 1: by design (Q1) this verb resets stage status only —
  // it never deletes the stale objects_to_create/ store — so the operator needs to be
  // told, in this SAME confirmation output, that re-running Stage 2 will very likely hit
  // installObjectsManifest's OBJECTS_ALREADY_EXISTS guard against that still-present
  // directory unless it is removed first. canonicalObjectsDirectory gives the exact path
  // so this can never drift from the real dirname.
  const objectsDir = canonicalObjectsDirectory(opts.runDir)
  process.stdout.write(
    `Reset dependency_classification to pending for ${opts.runDir}\n`
    + `${objectsDir} is left in place — re-running Stage 2 will refuse to overwrite it `
    + `(OBJECTS_ALREADY_EXISTS) with a newly-classified aggregate unless it is removed `
    + `first; remove ${objectsDir} before re-running dependency_classification.\n`,
  )
}
