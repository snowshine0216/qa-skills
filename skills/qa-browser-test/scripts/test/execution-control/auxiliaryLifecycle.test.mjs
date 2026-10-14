import { mkdtemp, mkdir, readFile, realpath, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { describe, expect, it } from 'vitest'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { advanceDispatchPoolOnDisk } from '../../lib/dispatch-control/advanceDispatchPoolCli.mjs'
import { readStageDispatches } from '../../lib/dispatch-control/stageDispatchLedger.mjs'
import { installTerminationEvidence } from '../dispatch-control/terminationLifecycleFixtures.mjs'
const ENTRY = join(process.cwd(), 'skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs')
const TWENTY_FOUR_SPAWN_BUDGET_MS = NODE_TIMEOUT_MS * 24 + 5000
const SEVEN_SPAWN_BUDGET_MS = NODE_TIMEOUT_MS * 7 + 5000
const TWO_SPAWN_BUDGET_MS = NODE_TIMEOUT_MS * 2 + 5000
const json = (path, value) => writeFile(path, `${JSON.stringify(value)}\n`)
const proposalDigest = (value) => sha256Bytes(canonicalLeanJson(Object.fromEntries( Object.entries(value).filter(([key]) => !['aux_id', 'proposal_digest', 'source_fingerprint'].includes(key)), )))
async function fixture(subtype, body = null) {
  const runDir = await mkdtemp(join(await realpath(tmpdir()), `qbt-aux-${subtype}-`))
  await mkdir(join(runDir, 'evidence'), { recursive: true })
  await json(join(runDir, 'run.json'), { run_id: 'run-aux' })
  await json(join(runDir, 'evidence', 'probe.json'), { observed: 'ready' })
  await json(join(runDir, 'coverage_execution_manifest.json'), { planned: ['S-1'] })
  const input = join(runDir, 'auxiliary-input.json')
  const envelope = {
    schema_version: 'qbt-auxiliary/v1', run_id: 'run-aux', subtype, scope: { environment_build: 'env@1', surface: 'library', fixture_id: 'F', revision: '7' },
    reset_epoch: 'epoch-1', parent_planned_ids: ['S-1'], body: body ?? { steps: ['Open fixture'], oracle: { kind: 'exists', expected: true },
      required_evidence: ['evidence/probe.json'], reset_recipe: ['close'] }, budgets: { max_active_seconds: 300, max_attempts: 2 }, lease_requirements: {}, }
  await json(input, { ...envelope, proposal_digest: proposalDigest(envelope) })
  return { runDir, input }
}
const cli = (args) => spawnSync(process.execPath, [ENTRY, ...args], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
describe('auxiliary lifecycle', () => {
  it('roundtrips readiness diagnosis and reprobe auxiliary attempts without planned coverage credit', { timeout: TWENTY_FOUR_SPAWN_BUDGET_MS }, async () => {
    for (const subtype of ['readiness', 'diagnosis', 'reprobe']) {
      const files = await fixture(subtype)
      const sessionOwnerDir = join(files.runDir, 'session-owner')
      const before = await readFile(join(files.runDir, 'coverage_execution_manifest.json'), 'utf8')
      const prepared = cli(['prepare-auxiliary', files.runDir, '--auxiliary-file', files.input, '--session-owner-dir', sessionOwnerDir])
      expect(prepared.status, prepared.stderr).toBe(0)
      const frozen = JSON.parse(prepared.stdout)
      expect(frozen.aux_id).toMatch(/^aux-[a-f0-9]{64}$/)
      const booked = cli(['mark-auxiliary-dispatched', files.runDir, '--aux-id', frozen.aux_id, '--attempt', '1', '--subagent', 'qa-scenario-executor',
        '--manifest-path', frozen.manifest_path, '--session-owner-dir', sessionOwnerDir])
      expect(booked.status, booked.stderr).toBe(0)
      const evidenceRef = `auxiliary/${frozen.aux_id}/attempts/1/evidence/probe.json`
      await mkdir(join(files.runDir, 'auxiliary', frozen.aux_id, 'attempts', '1', 'evidence'), { recursive: true })
      await json(join(files.runDir, evidenceRef), { observed: 'ready' })
      const checkpointFile = join(files.runDir, 'auxiliary-checkpoint.json')
      await json(checkpointFile, {
        schema_version: 'qbt-observation/v1', run_id: 'run-aux', unit_id: frozen.aux_id, kind: 'auxiliary', generation: 1, sequence: 1, step_or_check_id: 'probe',
        observation_kind: 'progress', observed_at: '2026-09-22T12:00:00.500Z', summary: 'Auxiliary probe reached its oracle', evidence_refs: [evidenceRef],
        source_fingerprint: frozen.source_fingerprint, scope: frozen.scope, })
      const checkpointed = cli(['record-checkpoint', files.runDir, '--checkpoint-file', checkpointFile])
      expect(checkpointed.status, checkpointed.stderr).toBe(0)
      const resultFile = frozen.output_path
      await mkdir(join(files.runDir, 'auxiliary', frozen.aux_id, 'attempts', '1'), { recursive: true })
      const result = {
        schema_version: 'qbt-auxiliary-result/v1', run_id: 'run-aux', aux_id: frozen.aux_id, generation: 1, proposal_digest: frozen.proposal_digest, scope: frozen.scope,
        source_fingerprint: frozen.source_fingerprint, reset_epoch: 'epoch-1', outcome: subtype === 'diagnosis' ? 'inconclusive' : 'passed',
        ...(subtype === 'diagnosis' ? {} : { oracle: { kind: 'exists', expected: true } }), observations: [{ kind: 'progress', summary: 'Probe completed' }],
        evidence_refs: [evidenceRef], started_at: '2026-09-22T12:00:00.000Z', finished_at: '2026-09-22T12:00:01.000Z', active_seconds: 1,
        usage: { input_tokens: 10, output_tokens: 5, usd_estimate: 0.01, tokens_source: 'agent_reported' }, }
      await json(resultFile, result)
      const stagedDir = join(sessionOwnerDir, '.playwright-cli', frozen.aux_id)
      await mkdir(stagedDir, { recursive: true })
      await writeFile(join(stagedDir, '001-probe.png'), 'png')
      // Simulate a crash after canonical result publication but before screenshots, // usage, terminal receipt, and controller effects were published.
      await json(join(files.runDir, 'auxiliary', frozen.aux_id, 'result.json'), result)
      const committed = cli(['commit-auxiliary', files.runDir, '--aux-id', frozen.aux_id, '--attempt', '1', '--result-file', resultFile, '--session-owner-dir', sessionOwnerDir])
      expect(committed.status, committed.stderr).toBe(0)
      expect(JSON.parse(committed.stdout).status).toBe('committed')
      const terminalReceipt = JSON.parse(await readFile(join(files.runDir, 'auxiliary', frozen.aux_id, 'attempts', '1', 'terminal_actor_receipt.json'), 'utf8'))
      expect(terminalReceipt.outcome).toBe(subtype === 'diagnosis' ? 'inconclusive' : 'passed')
      expect(terminalReceipt.actor).toEqual({
        subagent: 'qa-scenario-executor', manifest_path: frozen.manifest_path, })
      expect(terminalReceipt.dispatch_identity.kind).toBe('auxiliary')
      expect(await readFile(join(files.runDir, 'auxiliary', frozen.aux_id, 'screenshots', '001-probe.png'), 'utf8')).toBe('png')
      expect(JSON.parse(await readFile(join(files.runDir, 'auxiliary', frozen.aux_id, 'usage.json'), 'utf8'))).toMatchObject({ input_tokens: 10, output_tokens: 5 })
      expect(JSON.parse(await readFile(join(files.runDir, 'run_usage.json'), 'utf8'))
        .totals).toMatchObject({ input_tokens: 10, output_tokens: 5, total_tokens: 15 })
      const ledger = JSON.parse(await readFile(join(files.runDir, 'dispatch', 'stage_pool_requests.json'), 'utf8'))
      expect(ledger[0]).toMatchObject({ unit_kind: 'auxiliary', unit_id: frozen.aux_id, generation: 1 })
      expect(await readFile(join(files.runDir, 'coverage_execution_manifest.json'), 'utf8')).toBe(before)
      const legacyReceipt = { ...terminalReceipt }
      delete legacyReceipt.canonical_result_sha256
      await json(join(files.runDir, 'auxiliary', frozen.aux_id, 'attempts', '1', 'terminal_actor_receipt.json'), legacyReceipt)
      const repeated = cli(['commit-auxiliary', files.runDir, '--aux-id', frozen.aux_id, '--attempt', '1', '--result-file', resultFile, '--session-owner-dir', sessionOwnerDir])
      expect(repeated.status, repeated.stderr).toBe(0)
      expect(JSON.parse(repeated.stdout).status).toBe('already_committed')
      const usage = (await readFile(join(files.runDir, 'control', 'auxiliary_usage.jsonl'), 'utf8'))
        .trim().split('\n')
      expect(usage).toHaveLength(1)
      // Legacy replay stays compatible; budget refunds require the genuine exact receipt.
      await json(join(files.runDir, 'auxiliary', frozen.aux_id, 'attempts', '1', 'terminal_actor_receipt.json'), terminalReceipt)
      const retried = JSON.parse(cli(['prepare-auxiliary', files.runDir, '--auxiliary-file', files.input]).stdout)
      expect(retried.generation).toBe(2)
      expect(cli(['mark-auxiliary-dispatched', files.runDir, '--aux-id', retried.aux_id, '--attempt', '2', '--subagent', 'qa-scenario-executor',
        '--manifest-path', retried.manifest_path, '--session-owner-dir', sessionOwnerDir]).status).toBe(0)
      await json(retried.output_path, { ...result, generation: 2, outcome: 'inconclusive', oracle: undefined, evidence_refs: [], observations: [],
        started_at: '2026-09-22T12:01:00.000Z', finished_at: '2026-09-22T12:01:01.000Z' })
      const retryCommit = cli(['commit-auxiliary', files.runDir, '--aux-id', retried.aux_id, '--attempt', '2', '--result-file', retried.output_path, '--session-owner-dir', sessionOwnerDir])
      expect(retryCommit.status, retryCommit.stderr).toBe(0)
      expect(JSON.parse(retryCommit.stdout).status).toBe('committed')
    }
  })
  it('rejects exploration, forged identity, wrong generation and scenario-shaped results', { timeout: SEVEN_SPAWN_BUDGET_MS }, async () => {
    const exploration = await fixture('exploration')
    const unsupported = cli(['prepare-auxiliary', exploration.runDir, '--auxiliary-file', exploration.input])
    expect(unsupported.status).toBe(1)
    expect(unsupported.stderr).toContain('AUXILIARY_SUBTYPE_UNSUPPORTED')
    const files = await fixture('readiness')
    const frozen = JSON.parse(cli(['prepare-auxiliary', files.runDir, '--auxiliary-file', files.input]).stdout)
    const forged = cli(['mark-auxiliary-dispatched', files.runDir, '--aux-id', `aux-${'b'.repeat(64)}`, '--attempt', '1',
      '--subagent', 'qa-scenario-executor', '--manifest-path', frozen.manifest_path])
    expect(forged.status).toBe(1)
    expect(forged.stderr).toContain('AUXILIARY_IDENTITY_UNKNOWN')
    expect(cli(['mark-auxiliary-dispatched', files.runDir, '--aux-id', frozen.aux_id, '--attempt', '1', '--subagent', 'qa-scenario-executor', '--manifest-path', frozen.manifest_path]).status).toBe(0)
    await mkdir(join(files.runDir, 'auxiliary', frozen.aux_id, 'attempts', '1'), { recursive: true })
    await json(frozen.output_path, {
      schema_version: 'qbt-auxiliary-result/v1', run_id: 'run-aux', aux_id: frozen.aux_id, generation: 2, proposal_digest: frozen.proposal_digest, scope: frozen.scope, reset_epoch: 'epoch-1',
      outcome: 'passed', observations: [], evidence_refs: ['evidence/probe.json'], started_at: '2026-09-22T12:00:00.000Z', finished_at: '2026-09-22T12:00:01.000Z',
      active_seconds: 1, usage: null, usage_provenance: 'unavailable', })
    const wrongGeneration = cli(['commit-auxiliary', files.runDir, '--aux-id', frozen.aux_id, '--attempt', '1', '--result-file', frozen.output_path])
    expect(wrongGeneration.status).toBe(1)
    expect(wrongGeneration.stderr).toContain('AUXILIARY_RESULT_INVALID')
    const scenarioShaped = JSON.parse(await readFile(frozen.output_path, 'utf8'))
    await json(frozen.output_path, { ...scenarioShaped, generation: 1, scenario_id: 'S-1' })
    const masquerade = cli(['commit-auxiliary', files.runDir, '--aux-id', frozen.aux_id, '--attempt', '1', '--result-file', frozen.output_path])
    expect(masquerade.status).toBe(1)
    expect(masquerade.stderr).toContain('AUXILIARY_RESULT_INVALID')
    await json(frozen.output_path, { ...scenarioShaped, generation: 1, source_fingerprint: frozen.source_fingerprint, oracle: { kind: 'exists', expected: true },
      evidence_refs: ['../forged-outside-run.png'] })
    const forgedEvidence = cli(['commit-auxiliary', files.runDir, '--aux-id', frozen.aux_id, '--attempt', '1', '--result-file', frozen.output_path])
    expect(forgedEvidence.status).toBe(1)
    expect(forgedEvidence.stderr).toContain('AUXILIARY_EVIDENCE_INVALID')
  })
  it('binds checkpoints and stalled lifecycle to auxiliary authority for readiness diagnosis and reprobe', { timeout: TWO_SPAWN_BUDGET_MS }, async () => {
    const files = await fixture('readiness')
    const owner = join(files.runDir, 'owner')
    const prepared = JSON.parse(cli(['prepare-auxiliary', files.runDir, '--auxiliary-file', files.input, '--session-owner-dir', owner]).stdout)
    expect(cli(['mark-auxiliary-dispatched', files.runDir, '--aux-id', prepared.aux_id, '--attempt', '1', '--subagent', 'qa-scenario-executor', '--manifest-path', prepared.manifest_path,
      '--session-owner-dir', owner]).status).toBe(0)
    const [record] = await readStageDispatches(files.runDir, 'execution')
    const eventsPath = join(files.runDir, 'events.jsonl')
    const events = (await readFile(eventsPath, 'utf8')).trim().split('\n').map(JSON.parse)
    await writeFile(eventsPath, `${events.map((event) => JSON.stringify(event.kind === 'object_start' ? { ...event, timestamp: '2026-09-22T12:00:00.000Z' } : event)).join('\n')}\n`)
    await installTerminationEvidence(files.runDir, record, { spawnedAt: '2026-09-22T12:00:00.000Z', boundAt: '2026-09-22T12:00:01.000Z', requestedAt: '2026-09-22T12:46:00.000Z',
      terminatedAt: '2026-09-22T12:46:01.000Z' })
    const staged = join(owner, '.playwright-cli', prepared.aux_id)
    await mkdir(staged, { recursive: true }); await writeFile(join(staged, '001-stale.png'), 'stale')
    const advanced = await advanceDispatchPoolOnDisk({ runDir: files.runDir, observedAt: '2026-09-22T12:46:02.000Z', sessionOwnerDir: owner, close: async () => ({ ok: true, gone: true }),
      resumeStagePools: async () => ({ handled: false, manifest_path: null }), prepare: async () => ({ record: { requests: [] } }), dispatch: async () => ({ manifest_path: null, dispatched: [] }) })
    expect(advanced.execution_classic.retries).toEqual([prepared.aux_id])
    expect(await readFile(join(staged, '001-stale.png'), 'utf8').catch(() => null)).toBeNull()
    const journal = await readFile(eventsPath, 'utf8')
    expect(journal).toContain('"unit_kind":"auxiliary"'); expect(journal).toContain('"stage":"execution"')
    expect(await readFile(join(files.runDir, 'objects', prepared.aux_id, 'result.json'), 'utf8')
      .catch(() => null)).toBeNull()
  })
})
