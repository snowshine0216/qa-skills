/** Real temp-run/CLI boundary and deterministic test-owned description authoring. */
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnResilient } from '../../../../../../test-support/spawnResilient.mjs'
import { NODE_TIMEOUT_MS } from '../../../../../../test-support/childTimeouts.mjs'
import { defaultTask } from '../../../lib/run-context/workflowState.mjs'
import { defaultRun } from '../../../lib/run-context/runIdentity.mjs'
import { loadDescriptionContext } from '../../../lib/test-plan/checkpointDescriptionStage.mjs'
import { buildDescriptionPackets } from '../../../lib/test-plan/checkpointDescriptionContext.mjs'
import { resolveCommonSetupRefs } from '../../../lib/test-plan/commonSetup.mjs'

const TEST_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const FIXTURE_DIR = join(TEST_DIR, 'fixtures/coverage-contract-v2')
const PLAN_MD = readFileSync(join(FIXTURE_DIR, 'inline_qa_plan.md'), 'utf8')
const OBJECTS = JSON.parse(readFileSync(join(FIXTURE_DIR, 'objects_to_create.json'), 'utf8'))
export const readRunJson = (runDir, file) => JSON.parse(readFileSync(join(runDir, file), 'utf8'))
export const readWaveManifest = (runDir) => readRunJson(runDir, 'spawn_manifest_test_plan.json')

export function seedV2RunDir(runId, { reviewFeedback = null } = {}) {
  const runDir = mkdtempSync(join(tmpdir(), 'runstage-testplan-v2-dispatch-'))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'context/qa_plan_input.md'), PLAN_MD)
  writeFileSync(join(runDir, 'context/environment.json'), JSON.stringify({ project: 'CC-V2-DISPATCH', envs: {} }))
  // Deliberately retain the historical Stage-2 aggregate compatibility fixture.
  writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify(OBJECTS))
  const baseTask = defaultTask(runId, '', null, {})
  const task = { ...baseTask, status: 'in_progress', stages: { ...baseTask.stages,
    init: { status: 'completed', started_at: null, completed_at: null } } }
  writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({ ...defaultRun(runId), strategy_test_run_dir: '/tmp/no-strategy-cc-v2-dispatch' }))
  if (reviewFeedback) writeFileSync(join(runDir, 'review_feedback.md'), reviewFeedback)
  return runDir
}

export function runTestPlanStage(runDir) {
  return spawnResilient(process.execPath, [resolve(TEST_DIR, '../lib/pipeline/runStage.mjs'), 'test_plan', runDir], {
    env: { ...process.env, QA_CLARIFICATION_LEGACY: '1' }, encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
  })
}

export async function descriptionInputs(runDir) {
  const wave = readWaveManifest(runDir)
  const context = await loadDescriptionContext(runDir)
  const packets = buildDescriptionPackets(context)
  return { wave, context, packets }
}

function sourceStepFor(check, context) {
  const unit = context.coverageManifest.execution_units.find((u) => u.id === check.unit_id)
  const scenario = context.parsedPlan.scenarios.find((s) => s.id === unit.source_scenario_id)
  const { steps, warnings } = resolveCommonSetupRefs(scenario.steps, context.parsedPlan.commonSetup)
  if (warnings.length) throw new Error('Unresolved source fixture Common Setup')
  const stepIndex = steps.findIndex((s) => s.action && s.expected &&
    (check.check_kind !== 'acceptance' || (s.action === check.action && s.expected === check.expected)))
  if (stepIndex < 0) throw new Error(`Missing source action/oracle for ${unit.id}`)
  return { unit, scenario, stepIndex, step: steps[stepIndex] }
}

function authoredEntry(check, context) {
  const { unit, scenario, stepIndex, step } = sourceStepFor(check, context)
  const variation = check.check_kind === 'iteration'
    ? check.dimension ? `Exercise ${check.dimension} = ${check.value} using ${check.fixture_name}.`
      : `Verify secondary parity using ${check.fixture_name}.`
    : 'Verify the source acceptance result.'
  // Fixture authoring supplies structural input; it does not claim semantic approval.
  return { unit_id: unit.id, check_id: check.check_id,
    text: `In ${unit.surface}/${unit.mode}, ${variation} ${step.action}; ${step.expected}.`,
    source_refs: [{ scenario_id: scenario.id, step_index: stepIndex }] }
}

export function writeDescriptionDrafts({ wave, context, packets }) {
  for (const request of wave.requests) {
    const packet = packets.find((p) => p.id === request.packet_id)
    if (!packet) throw new Error(`Unknown emitted description packet ${request.packet_id}`)
    const entries = packet.checkIds.map((id) => authoredEntry(context.coverageManifest.checks.find((c) => c.check_id === id), context))
    writeFileSync(request.dispatch.args.output_file, JSON.stringify({ schema: 'qa-browser-checkpoint-description-draft/v1',
      coverage_manifest_content_hash: context.coverageManifest.content_hash, source_plan_sha256: context.sourcePlanSha256, entries }))
  }
}
