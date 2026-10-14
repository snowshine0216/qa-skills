import { spawnSync } from 'node:child_process'
import { mkdir, mkdtemp, readFile, realpath, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { readStageDispatches } from '../../lib/dispatch-control/stageDispatchLedger.mjs'
import { readEvents } from '../../lib/unit-commit/eventsLogger.mjs'
import { commitExecutionPolicy } from '../../lib/execution-control/policyRepository.mjs'
import { runAuxiliaryActionCli } from '../../lib/execution-control/auxiliaryActionCli.mjs'
import { recordCheckpoint, recordControlAck } from '../../lib/execution-control/checkpoints.mjs'
import { runControlTick } from '../../lib/execution-control/controlTick.mjs'
import { appendControllerEvent, drainCheckpoints } from '../../lib/execution-control/controllerRepository.mjs'
import { readActionBudget } from '../../lib/exploration/actionBudget.mjs'
import { readCharterJournal } from '../../lib/exploration/charterJournal.mjs'
import { parseArgs } from '../../lib/pipeline/cliArgs.mjs'
import { dispatchDirectVerb } from '../../lib/pipeline/directVerbs.mjs'
import { charter as charterFixture } from './fixtures/charterValidationFixtures.mjs'
const ENTRY = join(process.cwd(), 'skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs')
const writeJson = async (path, value) => { await mkdir(dirname(path), { recursive: true }); await writeFile(path, canonicalLeanJson(value)) }
const cli = (args) => spawnSync(process.execPath, [ENTRY, ...args], {
  cwd: process.cwd(), encoding: 'utf8', timeout: 20_000 })
const cliJson = (args) => {
  const result = cli(args); expect(result.status, result.stderr).toBe(0); return JSON.parse(result.stdout)
}
const bytesAt = async (paths) => Object.fromEntries(await Promise.all(paths.map(async (path) => (
  [path, await readFile(path, 'utf8')]))))
const sanitize = (value, runDir) => JSON.parse(canonicalLeanJson(value).replaceAll(runDir, '<RUN_DIR>'))
const indexed = (ref, raw, runDir) => { const value = sanitize(raw, runDir); return { ref, sha256: sha256Bytes(canonicalLeanJson(value)), raw_sha256: sha256Bytes(canonicalLeanJson(raw)), value } }
async function fixture() {
  const runDir = await mkdtemp(join(await realpath(tmpdir()), 'qbt-public-exploration-'))
  const owner = join(runDir, 'session-owner'); await mkdir(owner, { recursive: true })
  const scope = { environment_build: 'build-17', surface: 'Library-Dossier', fixture_id: 'dossier-save', account: 'mstr1', prerequisite_ids: ['fixture-7'] }
  const requirement = { prerequisite_id: 'fixture-7', scope, reset_epoch: 3, lease_requirements: { account: 'mstr1' } }
  const manifest = { coverage_contract_version: 3, plan_sha256: '7'.repeat(64),
    units: [{ unit_id: 'planned-A', priority: 'P2', initial_status: 'pending',
      requires: [requirement] }] }
  const policy = { schema_version: 'qbt-execution-policy/v1', run_id: 'run-fi3', mode: 'enforce',
    plan_digest: manifest.plan_sha256, manifest_digest: sha256Bytes(canonicalLeanJson(manifest)),
    budgets: { readiness: 2, observation: 10, diagnosis: 2, exploration: 1 } }
  const bindings = { schema_version: 'qbt-prerequisite-bindings/v1',
    plan_digest: policy.plan_digest, manifest_digest: policy.manifest_digest,
    bindings: [{ unit_id: 'planned-A', requires: [requirement] }] }
  const task = { run_id: policy.run_id, scenarios: [{ id: 'planned-A', priority: 'P2', status: 'pending' }] }
  const journal = { events: [], paused: false }
  await writeJson(join(runDir, 'coverage_execution_manifest.json'), manifest)
  await writeJson(join(runDir, 'run.json'), { run_id: policy.run_id, pw_session_name: 'session-1' })
  await writeJson(join(runDir, 'task.json'), task)
  await writeJson(join(runDir, 'coverage_v3_unit_journal.json'), journal)
  const committed = await commitExecutionPolicy({ runDir, policy, bindings, publicationSource: 'operator' })
  const leaseRef = 'evidence/operator-lease.json'; await writeJson(join(runDir, leaseRef), { owner: 'qa' })
  const leaseRequest = { schema_version: 'qbt-exploration-lease-request/v1', run_id: policy.run_id,
    policy_digest: committed.policy_digest, parent_planned_ids: ['planned-A'],
    prerequisite_ids: ['fixture-7'], scope, reset_epoch: 3, fixture_id: 'dossier-save',
    account: 'mstr1', evidence: { ref: leaseRef, sha256: sha256Bytes(await readFile(join(runDir, leaseRef))) } }
  const leaseFile = join(runDir, 'lease-request.json'); await writeJson(leaseFile, leaseRequest)
  const lease = cliJson(['assign-exploration-lease', runDir, '--lease-file', leaseFile])
  const source = { ref: 'evidence/risk.md', sha256: sha256Bytes('risk\n') }
  const oracleSource = { ref: 'evidence/oracle.md', sha256: sha256Bytes('oracle\n') }
  await writeFile(join(runDir, source.ref), 'risk\n'); await writeFile(join(runDir, oracleSource.ref), 'oracle\n')
  const fixtureLease = { lease_id: lease.lease_id, fixture_id: 'dossier-save', account: 'mstr1', reset_epoch: 3 }
  const base = charterFixture()
  const charter = charterFixture({ charter_id: undefined, proposal_digest: undefined,
    source_fingerprint: undefined, generation: undefined, run_id: policy.run_id,
    base_plan_digest: policy.plan_digest, base_manifest_digest: policy.manifest_digest,
    scope, prerequisite_ids: ['fixture-7'], fixture_lease: fixtureLease,
    risk: { ...base.risk, source_ref: source.ref, source_sha256: source.sha256 },
    oracle: { ...base.oracle, source_ref: oracleSource.ref } })
  const decision = { schema_version: 'qbt-exploration-parent-decision/v1', run_id: policy.run_id,
    policy_digest: committed.policy_digest, kind: 'seed', parent_planned_ids: ['planned-A'],
    lease_assignment_digest: lease.receipt_digest, rationale: 'Probe save and reopen risk',
    source, oracle_source: oracleSource, charter }
  const decisionFile = join(runDir, 'parent-decision.json'); await writeJson(decisionFile, decision)
  const plannedPaths = ['coverage_execution_manifest.json', 'task.json',
    'coverage_v3_unit_journal.json'].map((name) => join(runDir, name))
  return { runDir, owner, decisionFile, plannedPaths, plannedBefore: await bytesAt(plannedPaths) }
}
const directAction = async (args, invoke) => {
  const output = vi.spyOn(console, 'log').mockImplementation(() => {})
  try {
    const gateway = (input) => runAuxiliaryActionCli({ ...input, invoke })
    await dispatchDirectVerb(parseArgs(args), { runAuxiliaryActionCli: gateway })
    return JSON.parse(output.mock.calls.at(-1)[0])
  } finally { output.mockRestore() }
}
async function preparePublicAction() {
  const files = await fixture()
  cliJson(['submit-exploration-decision', files.runDir,
    '--exploration-decision-file', files.decisionFile])
  const ready = cliJson(['advance-dispatch-pool', files.runDir,
    '--session-owner-dir', files.owner]).control.work_ready[0]
  cliJson(['mark-auxiliary-dispatched', files.runDir, '--aux-id', ready.aux_id,
    '--attempt', '1', '--subagent', 'qa-scenario-executor', '--manifest-path', ready.manifest_path,
    '--session', 'session-1', '--session-owner-dir', files.owner])
  const manifest = JSON.parse(await readFile(join(files.runDir, 'auxiliary', ready.aux_id,
    'manifest.json'), 'utf8'))
  const context = { files, ready, manifest,
    attempt: join(files.runDir, 'auxiliary', ready.aux_id, 'attempts', '1') }
  await recordPublicCheckpoint(context, 1)
  const response = await tickAndAck(context, '2026-09-27T08:00:01.000Z')
  const invoke = vi.fn(async () => ({ status: 0, stdout: 'ok', stderr: '' }))
  await expect(runPublicAction(context, 1, invoke)).resolves.toMatchObject({ permit_sequence: 1 })
  return { ...context, response, invoke }
}
async function recordPublicCheckpoint(context, sequence) {
  const evidenceRef = `auxiliary/${context.ready.aux_id}/attempts/1/evidence/action-${sequence}.json`
  await writeJson(join(context.files.runDir, evidenceRef), { sequence })
  await recordCheckpoint(context.files.runDir, { schema_version: 'qbt-observation/v1',
    run_id: 'run-fi3', unit_id: context.ready.aux_id, kind: 'auxiliary', generation: 1,
    sequence, step_or_check_id: `action-${sequence}`, observation_kind: 'progress',
    observed_at: `2026-09-27T08:00:0${sequence}.000Z`, summary: `action ${sequence} ready`,
    evidence_refs: [evidenceRef], source_fingerprint: context.manifest.source_fingerprint,
    scope: context.manifest.scope })
}
async function tickAndAck(context, observedAt) {
  const tick = await runControlTick({ runDir: context.files.runDir, observedAt })
  const response = tick.decisions.find((decision) => decision.unit_id === context.ready.aux_id)
  await recordControlAck(context.files.runDir, { run_id: 'run-fi3',
    unit_id: context.ready.aux_id, kind: 'auxiliary', generation: 1,
    decision_id: response.decision_id, decision_sequence: response.decision_sequence,
    safe_stop: false })
  return response
}
async function runPublicAction(context, sequence, invoke) {
  const actionFile = join(context.attempt, 'actions', `action-${sequence}.json`)
  await writeJson(actionFile, ['snapshot'])
  return directAction(['run-exploration-action', context.files.runDir, '--aux-id',
    context.ready.aux_id, '--generation', '1', '--action-argv-file', actionFile], invoke)
}
describe('public exploration integration', () => {
  it('rejects unjournaled second checkpoint before browser invocation', async () => {
    const context = await preparePublicAction()
    await recordPublicCheckpoint(context, 2)
    const receiptPath = join(context.attempt, 'checkpoint_receipt.json')
    const receipt = JSON.parse(await readFile(receiptPath, 'utf8'))
    await writeJson(receiptPath, { ...receipt, highest_contiguous_sequence: 2 })

    const error = await runPublicAction(context, 2, context.invoke).catch((caught) => caught)
    expect(context.invoke).toHaveBeenCalledOnce()
    expect(error).toMatchObject({ code: 'ACTION_CONTROL_AUTHORITY_INVALID' })
    const budget = JSON.parse(await readFile(join(context.files.runDir, 'exploration',
      'action-budgets', `${context.ready.aux_id}-1.json`), 'utf8'))
    expect(budget.permits).toHaveLength(1)
  }, 200_000)

  it('rejects rewritten controller journal that removes the prior permit checkpoint', async () => {
    const context = await preparePublicAction()
    await recordPublicCheckpoint(context, 2)
    const checkpoint = JSON.parse(await readFile(join(context.attempt,
      'checkpoints', '2.json'), 'utf8'))
    const rewritten = { type: 'checkpoint',
      identity: `run-fi3:${context.ready.aux_id}:1:2`,
      checkpoint_digest: sha256Bytes(canonicalLeanJson(checkpoint)), ...checkpoint }
    await writeFile(join(context.files.runDir, 'control', 'events.jsonl'),
      canonicalLeanJson(rewritten))
    const receiptPath = join(context.attempt, 'checkpoint_receipt.json')
    const receipt = JSON.parse(await readFile(receiptPath, 'utf8'))
    await writeJson(receiptPath, { ...receipt, highest_contiguous_sequence: 2 })

    const error = await runPublicAction(context, 2, context.invoke).catch((caught) => caught)
    expect(context.invoke).toHaveBeenCalledOnce()
    expect(error).toMatchObject({ code: 'ACTION_CONTROL_AUTHORITY_INVALID' })
    expect((await readActionBudget(context.files.runDir, context.ready.aux_id, 1)).permits)
      .toHaveLength(1)
  }, 200_000)

  it('rejects corrupt controller journal tail before browser invocation', async () => {
    const context = await preparePublicAction()
    await recordPublicCheckpoint(context, 2)
    await tickAndAck(context, '2026-09-27T08:00:03.000Z')
    await writeFile(join(context.files.runDir, 'control', 'events.jsonl'), '{', { flag: 'a' })

    await expect(runPublicAction(context, 2, context.invoke)).rejects.toMatchObject({
      code: 'ACTION_CONTROL_AUTHORITY_INVALID',
    })
    expect(context.invoke).toHaveBeenCalledOnce()
    expect((await readActionBudget(context.files.runDir, context.ready.aux_id, 1)).permits)
      .toHaveLength(1)
  }, 200_000)

  it('rejects a non-object controller journal record with the typed authority error', async () => {
    const context = await preparePublicAction()
    await recordPublicCheckpoint(context, 2)
    await tickAndAck(context, '2026-09-27T08:00:03.000Z')
    await writeFile(join(context.files.runDir, 'control', 'events.jsonl'), 'null\n',
      { flag: 'a' })

    await expect(runPublicAction(context, 2, context.invoke)).rejects.toMatchObject({
      code: 'ACTION_CONTROL_AUTHORITY_INVALID',
    })
    expect(context.invoke).toHaveBeenCalledOnce()
    expect((await readActionBudget(context.files.runDir, context.ready.aux_id, 1)).permits)
      .toHaveLength(1)
  }, 200_000)

  it('rejects a parent response and ack without decision identity before browser invocation', async () => {
    const context = await preparePublicAction()
    await recordPublicCheckpoint(context, 2)
    await drainCheckpoints(context.files.runDir)
    await writeJson(join(context.attempt, 'control_response.json'), {
      generation: 1, decision: 'continue', evidence_cursor: 2,
    })
    await writeJson(join(context.attempt, 'control_ack.json'), { generation: 1 })

    const error = await runPublicAction(context, 2, context.invoke).catch((caught) => caught)
    expect(context.invoke).toHaveBeenCalledOnce()
    expect(error).toMatchObject({ code: 'ACTION_CONTROL_AUTHORITY_INVALID' })
    const budget = JSON.parse(await readFile(join(context.files.runDir, 'exploration',
      'action-budgets', `${context.ready.aux_id}-1.json`), 'utf8'))
    expect(budget.permits).toHaveLength(1)
  }, 200_000)

  it('permits second action after journaled checkpoint and fresh parent ack', async () => {
    const context = await preparePublicAction()
    await recordPublicCheckpoint(context, 2)
    await drainCheckpoints(context.files.runDir)

    await expect(runPublicAction(context, 2, context.invoke)).rejects.toMatchObject({
      code: 'ACTION_CONTROL_AUTHORITY_INVALID',
    })
    expect(context.invoke).toHaveBeenCalledOnce()
    await tickAndAck(context, '2026-09-27T08:00:03.000Z')
    await expect(runPublicAction(context, 2, context.invoke)).resolves.toMatchObject({
      permit_sequence: 2, checkpoint_sequence: 2,
    })
    expect(context.invoke).toHaveBeenCalledTimes(2)
  }, 200_000)

  it('refuses unacknowledged or stop_safe public action without browser invocation', async () => {
    const files = await fixture()
    cliJson(['submit-exploration-decision', files.runDir,
      '--exploration-decision-file', files.decisionFile])
    const ready = cliJson(['advance-dispatch-pool', files.runDir,
      '--session-owner-dir', files.owner]).control.work_ready[0]
    cliJson(['mark-auxiliary-dispatched', files.runDir, '--aux-id', ready.aux_id,
      '--attempt', '1', '--subagent', 'qa-scenario-executor', '--manifest-path', ready.manifest_path,
      '--session', 'session-1', '--session-owner-dir', files.owner])
    const manifest = JSON.parse(await readFile(join(files.runDir, 'auxiliary', ready.aux_id,
      'manifest.json'), 'utf8'))
    const evidenceRef = `auxiliary/${ready.aux_id}/attempts/1/evidence/progress.json`
    await writeJson(join(files.runDir, evidenceRef), { observed: 'ready' })
    await recordCheckpoint(files.runDir, { schema_version: 'qbt-observation/v1', run_id: 'run-fi3',
      unit_id: ready.aux_id, kind: 'auxiliary', generation: 1, sequence: 1,
      step_or_check_id: 'action-1', observation_kind: 'progress',
      observed_at: '2026-09-26T08:00:00.000Z', summary: 'ready for action',
      evidence_refs: [evidenceRef], source_fingerprint: manifest.source_fingerprint,
      scope: manifest.scope })
    await appendControllerEvent(files.runDir, { schema_version: 'qbt-controller-event/v1',
      type: 'checkpoint', run_id: 'run-fi3', unit_id: 'planned-A', kind: 'scenario',
      generation: 1, sequence: 1, observation_kind: 'prerequisite_failure',
      evidence_refs: ['evidence/operator-lease.json'], blocker_candidate: {
        prerequisite_id: 'fixture-7', scope: manifest.scope, reset_epoch: 3,
        cause_class: 'unresolved' } })
    const tick = await runControlTick({ runDir: files.runDir,
      observedAt: '2026-09-26T08:00:01.000Z' })
    const response = tick.decisions.find((decision) => decision.unit_id === ready.aux_id)
    expect(response).toMatchObject({ decision: 'stop_safe', reason: 'prerequisite_held' })
    await recordControlAck(files.runDir, { run_id: 'run-fi3', unit_id: ready.aux_id,
      kind: 'auxiliary', generation: 1, decision_id: response.decision_id,
      decision_sequence: response.decision_sequence, safe_stop: true })
    const actionFile = join(files.runDir, 'auxiliary', ready.aux_id, 'attempts', '1',
      'actions', 'action-1.json')
    await writeJson(actionFile, ['snapshot'])
    const invoke = vi.fn()
    await expect(directAction(['run-exploration-action', files.runDir, '--aux-id', ready.aux_id,
      '--generation', '1', '--action-argv-file', actionFile], invoke)).rejects.toMatchObject({
        code: 'ACTION_CONTROL_REFUSED',
      })
    expect(invoke).not.toHaveBeenCalled()
  }, 200_000)

  it('roundtrips public decision, advance, action, and terminal settlement without planned credit', async () => {
    const files = await fixture(), transcript = []
    const submitted = cliJson(['submit-exploration-decision', files.runDir,
      '--exploration-decision-file', files.decisionFile]); transcript.push('decision_submitted')
    const advance = () => cliJson(['advance-dispatch-pool', files.runDir,
      '--session-owner-dir', files.owner])
    const first = advance(), ready = first.control.work_ready[0]; transcript.push('work_ready')
    expect(ready).toMatchObject({ generation: 1, dispatch_request: expect.any(Object) })
    const repeated = advance().control.work_ready[0]
    expect(repeated).toMatchObject({ aux_id: ready.aux_id, request_id: ready.request_id })
    expect(JSON.parse(await readFile(join(files.runDir, 'auxiliary', ready.aux_id,
      'attempts', '1', 'attempt.json'), 'utf8'))).toMatchObject({ status: 'reserved' })
    expect((await readStageDispatches(files.runDir, 'execution')).filter((row) => (
      row.unit_kind === 'auxiliary' && row.unit_id === ready.aux_id))).toEqual([])
    const booked = cliJson(['mark-auxiliary-dispatched', files.runDir, '--aux-id', ready.aux_id,
      '--attempt', '1', '--subagent', 'qa-scenario-executor', '--manifest-path', ready.manifest_path,
      '--session', 'session-1', '--session-owner-dir', files.owner]); transcript.push('booked')
    expect(booked).toMatchObject({ status: 'dispatched', aux_id: ready.aux_id, generation: 1 })
    expect(advance().control.work_ready).toEqual([])
    const bookings = (await readStageDispatches(files.runDir, 'execution')).filter((row) => (
      row.unit_kind === 'auxiliary' && row.unit_id === ready.aux_id))
    expect(bookings).toHaveLength(1)
    const [dispatch] = bookings
    const identity = dispatch.dispatch_identity
    cliJson(['record-runtime-binding', files.runDir, '--kind', identity.kind, '--unit-id', identity.unit_id,
      '--attempt', '1', '--dispatch-id', identity.dispatch_id, '--dispatch-digest', identity.dispatch_digest,
      '--request-digest', identity.request_digest, '--runtime', 'codex', '--task-handle', 'task-fi3',
      '--manifest-path', dispatch.manifest_path, '--request-index', String(dispatch.request_index),
      '--spawned-at', '2026-09-24T08:00:00.000Z', '--bound-at', '2026-09-24T08:00:01.000Z'])
    const auxiliary = JSON.parse(await readFile(join(files.runDir, 'auxiliary', ready.aux_id,
      'manifest.json'), 'utf8'))
    const progressRef = `auxiliary/${ready.aux_id}/attempts/1/evidence/progress.json`
    await writeJson(join(files.runDir, progressRef), { observed: 'ready' })
    await recordCheckpoint(files.runDir, { schema_version: 'qbt-observation/v1', run_id: 'run-fi3',
      unit_id: ready.aux_id, kind: 'auxiliary', generation: 1, sequence: 1,
      step_or_check_id: 'action-1', observation_kind: 'progress',
      observed_at: '2026-09-24T08:00:02.000Z', summary: 'ready for action',
      evidence_refs: [progressRef], source_fingerprint: auxiliary.source_fingerprint,
      scope: auxiliary.scope })
    const control = (await runControlTick({ runDir: files.runDir,
      observedAt: '2026-09-24T08:00:03.000Z' })).decisions.find(
      (decision) => decision.unit_id === ready.aux_id)
    expect(control).toMatchObject({ decision: 'continue', reason: 'admission_clear' })
    await recordControlAck(files.runDir, { run_id: 'run-fi3', unit_id: ready.aux_id,
      kind: 'auxiliary', generation: 1, decision_id: control.decision_id,
      decision_sequence: control.decision_sequence, safe_stop: false })
    const actionFile = join(files.runDir, 'auxiliary', ready.aux_id, 'attempts', '1',
      'actions', 'action-1.json'); await writeJson(actionFile, ['snapshot', '--filename', 'fi3.png'])
    const invoke = vi.fn(async () => ({ status: 0, stdout: 'captured\n', stderr: '', error: null }))
    const action = await directAction(['run-exploration-action', files.runDir, '--aux-id', ready.aux_id,
      '--generation', '1', '--action-argv-file', actionFile], invoke); transcript.push('permit_completed')
    expect(action).toMatchObject({ status: 0, permit_sequence: 1, timed_out: false })
    expect(invoke).toHaveBeenCalledWith(expect.objectContaining({ bin: 'playwright-cli',
      argv: ['-s=session-1', 'snapshot', '--filename', 'fi3.png'], cwd: files.owner }))
    const liveBudget = await readActionBudget(files.runDir, ready.aux_id, 1)
    const permit = liveBudget.permits[0]
    const evidenceRef = `auxiliary/${ready.aux_id}/attempts/1/evidence/positive.json`
    await writeJson(join(files.runDir, evidenceRef), { observed: 'selection persisted' })
    const start = (await readEvents(files.runDir)).find((event) => event.kind === 'object_start'
      && event.object_name === ready.aux_id).timestamp
    const finished = permit.completed_at
    const activeSeconds = (Date.parse(finished) - Date.parse(start)) / 1000
    expect(Date.parse(start) <= Date.parse(permit.consumed_at)
      && Date.parse(permit.consumed_at) <= Date.parse(permit.completed_at)
      && Date.parse(permit.completed_at) <= Date.parse(finished)).toBe(true)
    const resultFile = join(files.runDir, 'auxiliary', ready.aux_id, 'attempts', '1', 'result-input.json')
    await writeJson(resultFile, { schema_version: 'qbt-auxiliary-result/v1', run_id: 'run-fi3',
      aux_id: ready.aux_id, generation: 1, proposal_digest: auxiliary.proposal_digest,
      source_fingerprint: auxiliary.source_fingerprint, scope: auxiliary.scope,
      reset_epoch: auxiliary.reset_epoch, outcome: 'passed', observations: [],
      evidence_refs: [evidenceRef], oracle: auxiliary.body.oracle,
      positive_control: { passed: true, evidence_refs: [evidenceRef] },
      action_receipt_refs: [`auxiliary/${ready.aux_id}/attempts/1/actions/action-1.json.route-receipt.json`],
      started_at: start, finished_at: finished, active_seconds: activeSeconds,
      usage: { input_tokens: 1, output_tokens: 1, usd_estimate: 0 } })
    const committed = cliJson(['commit-auxiliary', files.runDir, '--aux-id', ready.aux_id,
      '--attempt', '1', '--result-file', resultFile]); transcript.push('terminal_settled')
    expect(committed).toMatchObject({ status: 'committed', outcome: 'passed' })
    const budget = await readActionBudget(files.runDir, ready.aux_id, 1)
    const [risk] = await readCharterJournal(files.runDir)
    const result = JSON.parse(await readFile(join(files.runDir, 'auxiliary', ready.aux_id,
      'result.json'), 'utf8'))
    expect(budget).toMatchObject({ status: 'settled', permits: [{ sequence: 1 }] })
    expect(risk).toMatchObject({ charter_id: ready.aux_id, disposition: 'passed', planned_credit: false })
    expect(result).toMatchObject({ aux_id: ready.aux_id, outcome: 'passed' })
    const plannedAfter = await bytesAt(files.plannedPaths)
    expect(plannedAfter).toEqual(files.plannedBefore)
    const pointer = JSON.parse(await readFile(join(files.runDir, 'exploration', 'commits',
      `${ready.aux_id}.json`), 'utf8'))
    const decisionReceipt = JSON.parse(await readFile(join(files.runDir, 'exploration',
      'parent_decisions', 'receipts', `${submitted.decision_id}.json`), 'utf8'))
    expect(decisionReceipt).toMatchObject({ disposition: 'published', aux_id: ready.aux_id,
      generation: 1, pointer_digest: sha256Bytes(canonicalLeanJson(pointer)) })
    expect(pointer.reservation_identity).toMatchObject({ aux_id: ready.aux_id, generation: 1,
      reservation_digest: budget.reservation_digest })
    const decisionRef = `exploration/parent_decisions/${String(submitted.sequence).padStart(12, '0')}-${submitted.decision_id}.json`
    const routeRef = `auxiliary/${ready.aux_id}/attempts/1/actions/action-1.json.route-receipt.json`
    const terminalRef = `auxiliary/${ready.aux_id}/attempts/1/terminal_actor_receipt.json`
    const artifact = async (ref) => indexed(ref, JSON.parse(await readFile(join(files.runDir, ref), 'utf8')), files.runDir)
    const packet = { schema_version: 'qbt-fi3-public-entry-packet/v1',
      provenance: { synthetic_fixture: true, browser_invoke: 'mocked', simulated_result: true,
        product_observation: 'none', manual_playwright_e2_ref: 'runs/20260923-stage-2/reports/s2/bounded-charter-review.md' },
      test_source: { ref: 'skills/qa-browser-test/scripts/test/exploration/publicExplorationIntegration.test.mjs',
        sha256: sha256Bytes(await readFile(new URL(import.meta.url))) },
      identities: { run_id: 'run-fi3', decision_id: submitted.decision_id,
        charter_id: ready.aux_id, booking_aux_id: dispatch.unit_id, generation: dispatch.generation,
        dispatch_id: identity.dispatch_id, dispatch_digest: identity.dispatch_digest,
        reservation_digest: budget.reservation_digest, permit_sequence: permit.sequence,
        repeated_request_id: repeated.request_id },
      artifacts: { decision: await artifact(decisionRef),
        parent_decision_receipt: indexed(`exploration/parent_decisions/receipts/${submitted.decision_id}.json`, decisionReceipt, files.runDir),
        pointer: indexed(`exploration/commits/${ready.aux_id}.json`, pointer, files.runDir),
        booked_dispatch: indexed('dispatch/stage_pool_requests.json#booked-auxiliary', dispatch, files.runDir),
        route_receipt: await artifact(routeRef), budget: indexed(`exploration/action-budgets/${ready.aux_id}-1.json`, budget, files.runDir),
        permit: indexed(`exploration/action-budgets/${ready.aux_id}-1.json#permit-1`, permit, files.runDir),
        terminal_result: indexed(`auxiliary/${ready.aux_id}/result.json`, result, files.runDir),
        terminal_receipt: await artifact(terminalRef), risk_journal: indexed(`exploration/risk_journal.jsonl#${ready.aux_id}`, risk, files.runDir) },
      planned_artifacts: Object.entries(files.plannedBefore).map(([path, before]) => ({
        ref: path.slice(files.runDir.length + 1), before_sha256: sha256Bytes(before),
        after_sha256: sha256Bytes(plannedAfter[path]), unchanged: before === plannedAfter[path] })),
      outcome: result.outcome, budget_status: budget.status, risk_disposition: risk.disposition,
      planned_credit: risk.planned_credit, transcript }
    expect(packet).toMatchObject({ planned_credit: false, provenance: {
      synthetic_fixture: true, browser_invoke: 'mocked', simulated_result: true,
      product_observation: 'none' }, transcript: [
      'decision_submitted', 'work_ready', 'booked', 'permit_completed', 'terminal_settled'] })
    expect(Object.values(packet.artifacts).every((entry) => entry.sha256 === sha256Bytes(canonicalLeanJson(entry.value)))).toBe(true)
    if (process.env.FI3_PUBLIC_ENTRY_RECEIPT) await writeJson(process.env.FI3_PUBLIC_ENTRY_RECEIPT, packet)
  }, 200_000)
})
