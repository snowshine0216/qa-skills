import { mkdtemp, mkdir, readFile, realpath, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { describe, expect, it } from 'vitest'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { readStageDispatches } from '../../lib/dispatch-control/stageDispatchLedger.mjs'
import { installRuntimeBinding } from '../dispatch-control/terminationLifecycleFixtures.mjs'
import { appendControllerEvent, readControllerEvents } from '../../lib/execution-control/controllerRepository.mjs'
const ENTRY = join(process.cwd(), 'skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs')
const TWENTY_ONE_SPAWN_BUDGET_MS = NODE_TIMEOUT_MS * 21 + 5000, FIFTEEN_SPAWN_BUDGET_MS = NODE_TIMEOUT_MS * 15 + 5000
const SIX_SPAWN_BUDGET_MS = NODE_TIMEOUT_MS * 6 + 5000, THREE_SPAWN_BUDGET_MS = NODE_TIMEOUT_MS * 3 + 5000
const json = (path, value) => writeFile(path, `${JSON.stringify(value)}\n`)
const digest = (value) => sha256Bytes(canonicalLeanJson(Object.fromEntries(Object.entries(value).filter(
  ([key]) => !['aux_id', 'proposal_digest', 'source_fingerprint'].includes(key)))))
const cli = (args) => spawnSync(process.execPath, [ENTRY, ...args], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
const mark = (files, prepared) => cli(['mark-auxiliary-dispatched', files.runDir, '--aux-id',
  prepared.aux_id, '--attempt', '1', '--subagent', 'qa-scenario-executor', '--manifest-path', prepared.manifest_path])
const commit = (files, prepared) => cli(['commit-auxiliary', files.runDir, '--aux-id', prepared.aux_id,
  '--attempt', String(prepared.generation), '--result-file', prepared.output_path])
const passResult = (prepared, evidenceRef, overrides = {}) => {
  const stamp = Date.now()
  return { schema_version: 'qbt-auxiliary-result/v1', run_id: 'run-aux',
    aux_id: prepared.aux_id, generation: 1, proposal_digest: prepared.proposal_digest,
    source_fingerprint: prepared.source_fingerprint, scope: prepared.scope, reset_epoch: 'epoch-1',
    outcome: 'passed', oracle: { kind: 'exists', expected: true }, observations: [], evidence_refs: [evidenceRef],
    started_at: new Date(stamp - 1000).toISOString(), finished_at: new Date(stamp).toISOString(),
    active_seconds: 1, usage: null, usage_provenance: 'unavailable', ...overrides }
}
async function fixture(subtype = 'readiness', leaseRequirements = {}, bodyOverrides = {}) {
  const runDir = await mkdtemp(join(await realpath(tmpdir()), `qbt-aux-authority-${subtype}-`))
  await mkdir(join(runDir, 'evidence'), { recursive: true })
  await json(join(runDir, 'run.json'), { run_id: 'run-aux' })
  await json(join(runDir, 'evidence', 'probe.json'), { ready: true })
  const input = join(runDir, 'auxiliary-input.json')
  const envelope = { schema_version: 'qbt-auxiliary/v1', run_id: 'run-aux', subtype,
    scope: { environment_build: 'env@1', surface: 'library', fixture_id: 'F', revision: '7' },
    reset_epoch: 'epoch-1', parent_planned_ids: ['S-1'],
    body: { steps: ['Open fixture'], oracle: { kind: 'exists', expected: true },
      required_evidence: ['evidence/probe.json'], reset_recipe: ['close'], ...bodyOverrides },
    budgets: { max_active_seconds: 300, max_attempts: 2 }, lease_requirements: leaseRequirements }
  await json(input, { ...envelope, proposal_digest: digest(envelope) })
  return { runDir, input }
}
describe('auxiliary authority', () => {
  it('binds frozen authority and retains legacy unbound reprobe terminal history', { timeout: TWENTY_ONE_SPAWN_BUDGET_MS }, async () => {
    for (const subtype of ['readiness', 'diagnosis', 'reprobe']) {
      const files = await fixture(subtype)
      const prepared = JSON.parse(cli(['prepare-auxiliary', files.runDir, '--auxiliary-file', files.input]).stdout)
      const manifestBytes = await readFile(prepared.manifest_path, 'utf8')
      const prompt = JSON.parse(manifestBytes).requests[0].dispatch.args.task
      expect(prompt).toContain(`Source fingerprint: ${prepared.source_fingerprint}`)
      expect(prompt).toContain(`Scope: ${JSON.stringify(prepared.scope)}`)
      expect(mark(files, prepared).status).toBe(0)
      const evidenceRef = `auxiliary/${prepared.aux_id}/attempts/1/evidence/probe.json`
      await mkdir(join(files.runDir, 'auxiliary', prepared.aux_id, 'attempts', '1', 'evidence'), { recursive: true })
      await json(join(files.runDir, evidenceRef), { ready: true })
      const checkpointFile = join(files.runDir, 'checkpoint.json')
      const checkpoint = { schema_version: 'qbt-observation/v1', run_id: 'run-aux',
        unit_id: prepared.aux_id, kind: 'auxiliary', generation: 1, sequence: 1,
        step_or_check_id: 'probe', observation_kind: 'progress',
        observed_at: '2026-09-22T12:00:00.500Z', summary: 'probe',
        evidence_refs: [evidenceRef], source_fingerprint: prepared.source_fingerprint,
        scope: prepared.scope }
      await json(checkpointFile, { ...checkpoint, source_fingerprint: 'f'.repeat(64) })
      expect(cli(['record-checkpoint', files.runDir, '--checkpoint-file', checkpointFile]).stderr)
        .toContain('CHECKPOINT_SOURCE_FINGERPRINT_INVALID')
      await json(checkpointFile, { ...checkpoint, scope: { ...prepared.scope, revision: 'forged' } })
      expect(cli(['record-checkpoint', files.runDir, '--checkpoint-file', checkpointFile]).stderr)
        .toContain('CHECKPOINT_AUXILIARY_SCOPE_INVALID')
      await json(checkpointFile, checkpoint)
      expect(cli(['record-checkpoint', files.runDir, '--checkpoint-file', checkpointFile]).status).toBe(0)
      const original = JSON.parse(await readFile(files.input, 'utf8'))
      await json(files.input, { ...original,
        body: { ...original.body, oracle: { kind: 'exists', expected: false } } })
      const conflict = cli(['prepare-auxiliary', files.runDir, '--auxiliary-file', files.input])
      expect(conflict.status).toBe(1)
      expect(conflict.stderr).toContain('AUXILIARY_PROPOSAL_DIGEST_INVALID')
      expect(await readFile(prepared.manifest_path, 'utf8')).toBe(manifestBytes)
      if (subtype !== 'reprobe') continue
      await json(prepared.output_path, passResult(prepared, evidenceRef))
      expect(commit(files, prepared).status).toBe(0)
      expect((await readControllerEvents(files.runDir)).some((event) => ['blocker_resolved', 'reprobe_superseded'].includes(event.type))).toBe(false)
    }
  })
  it('enforces time attempt and lease authority while preserving unknown provenance', { timeout: FIFTEEN_SPAWN_BUDGET_MS }, async () => {
    const files = await fixture('readiness', { session: 'qa-owned' })
    const owner = join(files.runDir, 'owned-session')
    const prepared = JSON.parse(cli(['prepare-auxiliary', files.runDir, '--auxiliary-file',
      files.input, '--session-owner-dir', owner]).stdout)
    const mark = (session) => cli(['mark-auxiliary-dispatched', files.runDir,
      '--aux-id', prepared.aux_id, '--attempt', '1', '--subagent', 'qa-scenario-executor',
      '--manifest-path', prepared.manifest_path, '--session', session, '--session-owner-dir', owner])
    expect(mark('wrong').stderr).toContain('AUXILIARY_LEASE_AUTHORITY_MISSING')
    expect(mark('qa-owned').status).toBe(0)
    const evidenceRef = `auxiliary/${prepared.aux_id}/attempts/1/evidence/probe.json`
    await mkdir(join(files.runDir, 'auxiliary', prepared.aux_id, 'attempts', '1', 'evidence'), { recursive: true })
    await json(join(files.runDir, evidenceRef), { ready: true })
    const attemptPath = join(files.runDir, 'auxiliary', prepared.aux_id, 'attempts', '1', 'attempt.json')
    const attempt = JSON.parse(await readFile(attemptPath, 'utf8'))
    expect(attempt.budget_provenance.overall_run_budget).toBe('unavailable')
    const now = Date.now(), result = passResult(prepared, evidenceRef,
      { active_seconds: null, active_seconds_provenance: 'unavailable' })
    await json(prepared.output_path, { ...result, active_seconds: 301 })
    expect(commit(files, prepared).stderr).toContain('AUXILIARY_RESULT_INVALID')
    await json(attemptPath, { ...attempt, deadline: new Date(now - 1).toISOString() })
    await json(prepared.output_path, result)
    expect(commit(files, prepared).stderr).toContain('AUXILIARY_BUDGET_EXCEEDED')
    await json(attemptPath, attempt)
    expect(commit(files, prepared).stderr).toContain('AUXILIARY_LEASE_AUTHORITY_MISSING')
    await installRuntimeBinding(files.runDir, (await readStageDispatches(files.runDir, 'execution'))[0])
    expect(commit(files, prepared).status).toBe(0)
    expect(JSON.parse(await readFile(join(files.runDir, 'auxiliary', prepared.aux_id,
      'usage.json'), 'utf8'))).toMatchObject({ duration_ms: null,
      duration_provenance: 'unavailable', usage_provenance: 'unavailable' })
    const unknownRetry = cli(['prepare-auxiliary', files.runDir, '--auxiliary-file', files.input])
    expect(unknownRetry.stderr).toContain('AUXILIARY_BUDGET_EXHAUSTED')
    const measured = await fixture('readiness', { session: 'qa-owned' })
    const measuredOwner = join(measured.runDir, 'owned-session')
    const first = JSON.parse(cli(['prepare-auxiliary', measured.runDir, '--auxiliary-file', measured.input,
      '--session-owner-dir', measuredOwner]).stdout)
    expect(cli(['mark-auxiliary-dispatched', measured.runDir, '--aux-id', first.aux_id, '--attempt', '1',
      '--subagent', 'qa-scenario-executor', '--manifest-path', first.manifest_path,
      '--session', 'qa-owned', '--session-owner-dir', measuredOwner]).status).toBe(0)
    await installRuntimeBinding(measured.runDir, (await readStageDispatches(measured.runDir, 'execution'))[0])
    const measuredRef = `auxiliary/${first.aux_id}/attempts/1/evidence/probe.json`
    await mkdir(join(measured.runDir, measuredRef, '..'), { recursive: true })
    await json(join(measured.runDir, measuredRef), { ready: true })
    await json(first.output_path, passResult(first, measuredRef))
    expect(commit(measured, first).status).toBe(0)
    const original = JSON.parse(await readFile(measured.input, 'utf8'))
    const changed = (expected) => ({ ...original, body: { ...original.body,
      oracle: { kind: 'exists', expected } } })
    const secondInput = changed('second')
    await json(measured.input, { ...secondInput, proposal_digest: digest(secondInput) })
    const second = JSON.parse(cli(['prepare-auxiliary', measured.runDir,
      '--auxiliary-file', measured.input, '--session-owner-dir', measuredOwner]).stdout)
    expect(second.generation).toBe(2)
    expect(cli(['mark-auxiliary-dispatched', measured.runDir, '--aux-id', second.aux_id,
      '--attempt', '2', '--subagent', 'qa-scenario-executor', '--manifest-path', second.manifest_path,
      '--session', 'qa-owned', '--session-owner-dir', measuredOwner]).status).toBe(0)
    await installRuntimeBinding(measured.runDir, (await readStageDispatches(measured.runDir, 'execution'))
      .find(row => row.unit_id === second.aux_id))
    const secondRef = `auxiliary/${second.aux_id}/attempts/2/evidence/probe.json`
    await mkdir(join(measured.runDir, secondRef, '..'), { recursive: true })
    await json(join(measured.runDir, secondRef), { ready: true })
    await json(second.output_path, passResult(second, secondRef, { generation: 2,
      oracle: secondInput.body.oracle }))
    expect(commit(measured, second).status).toBe(0)
    const thirdInput = changed('third')
    await json(measured.input, { ...thirdInput, proposal_digest: digest(thirdInput) })
    const exhausted = cli(['prepare-auxiliary', measured.runDir, '--auxiliary-file', measured.input])
    expect(exhausted.status).toBe(1)
    expect(exhausted.stderr).toContain('AUXILIARY_BUDGET_EXHAUSTED: tuple allowance exhausted')
  })
  it('rejects readiness pass with forged oracle fingerprint generation scope or evidence', { timeout: SIX_SPAWN_BUDGET_MS }, async () => {
    const files = await fixture('readiness')
    const prepared = JSON.parse(cli(['prepare-auxiliary', files.runDir, '--auxiliary-file', files.input]).stdout)
    expect(mark(files, prepared).status).toBe(0)
    const evidenceRef = `auxiliary/${prepared.aux_id}/attempts/1/evidence/probe.json`
    await mkdir(join(files.runDir, 'auxiliary', prepared.aux_id, 'attempts', '1', 'evidence'), { recursive: true })
    await json(join(files.runDir, evidenceRef), { ready: true })
    const base = passResult(prepared, evidenceRef)
    for (const forged of [{ ...base, oracle: { kind: 'exists', expected: false } },
      { ...base, source_fingerprint: 'f'.repeat(64) }, { ...base, generation: 2 },
      { ...base, scope: { ...base.scope, revision: 'forged' } }]) {
      await json(prepared.output_path, forged)
      expect(commit(files, prepared).status).toBe(1)
    }
  })
  it('rejects a forged reprobe pass before writing terminal state', { timeout: SIX_SPAWN_BUDGET_MS }, async () => {
    const requestId = 'request-reprobe', blockerId = 'blocker-reprobe'
    const files = await fixture('reprobe', {}, { blocker_id: blockerId, request_id: requestId })
    const prepared = JSON.parse(cli(['prepare-auxiliary', files.runDir, '--auxiliary-file', files.input]).stdout)
    await appendControllerEvent(files.runDir, { type: 'blocker_resolution_requested',
      blocker_id: blockerId, request_id: requestId, scope: prepared.scope, reset_epoch: 'epoch-1' })
    expect(mark(files, prepared).status).toBe(0)
    const evidenceRef = `auxiliary/${prepared.aux_id}/attempts/1/evidence/probe.json`
    await mkdir(join(files.runDir, 'auxiliary', prepared.aux_id, 'attempts', '1', 'evidence'), { recursive: true })
    await json(join(files.runDir, evidenceRef), { ready: true })
    const base = passResult(prepared, evidenceRef)
    for (const forged of [{ ...base, source_fingerprint: 'f'.repeat(64) },
      { ...base, oracle: { kind: 'exists', expected: false } }]) {
      await json(prepared.output_path, forged)
      const committed = commit(files, prepared)
      expect(committed.status).toBe(1)
      expect(committed.stderr).toContain('AUXILIARY_REPROBE_AUTHORITY_INVALID')
    }
    await writeFile(join(files.runDir, 'control', 'events.jsonl'), '')
    await json(prepared.output_path, base)
    const unknown = commit(files, prepared)
    expect(unknown.stderr).toContain('AUXILIARY_REPROBE_REQUEST_INVALID')
    await json(prepared.output_path, { ...base, outcome: 'cancelled' })
    const cancelled = commit(files, prepared)
    expect(cancelled.stderr).toContain('AUXILIARY_REPROBE_REQUEST_INVALID')
    const receipt = join(files.runDir, 'auxiliary', prepared.aux_id, 'attempts', '1',
      'terminal_actor_receipt.json')
    expect(await readFile(receipt, 'utf8').catch((error) => error.code)).toBe('ENOENT')
  })
  it('persists diagnosis observations and uncertain cause state without resolving the blocker', { timeout: THREE_SPAWN_BUDGET_MS }, async () => {
    const files = await fixture('diagnosis')
    const prepared = JSON.parse(cli(['prepare-auxiliary', files.runDir, '--auxiliary-file', files.input]).stdout)
    expect(mark(files, prepared).status).toBe(0)
    const evidenceRef = `auxiliary/${prepared.aux_id}/attempts/1/evidence/diagnosis.json`
    await mkdir(join(files.runDir, 'auxiliary', prepared.aux_id, 'attempts', '1', 'evidence'), { recursive: true })
    await json(join(files.runDir, evidenceRef), { cause: 'uncertain' })
    await json(prepared.output_path, passResult(prepared, evidenceRef,
      { outcome: 'inconclusive', observations: [{ cause_class: 'unresolved' }] }))
    expect(commit(files, prepared).status).toBe(0)
    const events = await readControllerEvents(files.runDir)
    expect(events).toContainEqual(expect.objectContaining({ type: 'diagnosis_observed',
      state: 'uncertain', aux_id: prepared.aux_id }))
    expect(events.some((event) => event.type === 'prerequisite_ready')).toBe(false)
  })
})
