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
import { readJson } from '../../../../../lib/json-io.mjs'
import { addWaiver, readGateWaiver, writeGateWaiver } from './gateWaiver.mjs'
import { loadV3Runtime, ingestV3Results } from './v3ExecutionRuntime.mjs'
import { deriveUnitStatuses } from './statusAggregate.mjs'
import { loadState, saveState, resetStage } from '../run-context/workflowState.mjs'
import { canonicalObjectsDirectory } from '../object-provisioning/objectsRecovery.mjs'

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

  const manifest = await readJson(join(opts.runDir, 'coverage_execution_manifest.json'), null)
  if (manifest?.coverage_contract_version !== 3) {
    fail('reingest-unit: this run has no frozen coverage-contract v3 manifest')
  }
  const runtime = await loadV3Runtime(opts.runDir, manifest)
  if (!runtime.view.units.some((unit) => unit.unit_id === opts.unitId)) {
    fail(`reingest-unit: unknown unit "${opts.unitId}" — it is not in the frozen manifest`)
  }

  const before = deriveUnitStatuses(runtime.view, runtime.document.events).get(opts.unitId)
  const next = await ingestV3Results(opts.runDir, runtime, { reingestUnitIds: [opts.unitId] })
  const after = deriveUnitStatuses(next.view, next.document.events).get(opts.unitId)
  process.stdout.write(`Re-ingested ${opts.unitId}: ${before ?? 'unknown'} -> ${after ?? 'unknown'}\n`)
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
