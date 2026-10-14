import { mkdtemp, mkdir, readFile, realpath, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { describe, expect, it } from 'vitest'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { commitExecutionPolicy } from '../../lib/execution-control/policyRepository.mjs'
import { assertUnitAdmission, filterUnitsByScopedAdmission } from '../../lib/execution-control/scopedAdmission.mjs'
import { advanceExecutionControl } from '../../lib/dispatch-control/executionControlAdvance.mjs'
import { readControllerEvents } from '../../lib/execution-control/controllerRepository.mjs'

const ENTRY = join(process.cwd(), 'skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs')
const TWO_SPAWN_BUDGET_MS = NODE_TIMEOUT_MS * 2 + 5000
const THREE_SPAWN_BUDGET_MS = NODE_TIMEOUT_MS * 3 + 5000
const cli = (args) => spawnSync(process.execPath, [ENTRY, ...args], {
  encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
})
const json = (path, value) => writeFile(path, `${JSON.stringify(value)}\n`)
const scopeF = { environment_build: 'env@1', surface: 'library', fixture_id: 'F' }
const scopeG = { environment_build: 'env@1', surface: 'library', fixture_id: 'G' }
const probe = { steps: ['Open fixture'], oracle: { kind: 'exists', expected: true },
  required_evidence: ['probe screenshot'], reset_recipe: ['close'] }
const requirement = (id, scope) => ({ prerequisite_id: id, scope, reset_epoch: 'epoch-1',
  cause_class: 'fixture', readiness_probe: probe, lease_requirements: {} })

async function fixture(mode = 'enforce', deadline = null) {
  const runDir = await mkdtemp(join(await realpath(tmpdir()), 'qbt-readiness-gate-'))
  const units = [{ unit_id: 'A', requires: [requirement('fixture-F', scopeF)] },
    { unit_id: 'B', requires: [requirement('fixture-F', scopeF)] },
    { unit_id: 'D', requires: [] }]
  const manifest = { coverage_contract_version: 3, plan_sha256: 'plan', units }
  const manifestDigest = sha256Bytes(canonicalLeanJson(manifest))
  await json(join(runDir, 'coverage_execution_manifest.json'), manifest)
  await json(join(runDir, 'run.json'), { run_id: 'run-ready', ...(deadline ? { deadline } : {}) })
  await json(join(runDir, 'task.json'), { run_id: 'run-ready', scenarios: units.map(({ unit_id }) => ({ id: unit_id })) })
  await commitExecutionPolicy({ runDir,
    policy: { schema_version: 'qbt-execution-policy/v1', mode, plan_digest: 'plan', manifest_digest: manifestDigest },
    bindings: { schema_version: 'qbt-prerequisite-bindings/v1', plan_digest: 'plan',
      manifest_digest: manifestDigest, bindings: units.map(({ unit_id, requires }) => ({ unit_id, requires })) } })
  return { runDir, units }
}

async function prepareAndMark(files) {
  const first = await advanceExecutionControl({ runDir: files.runDir,
    observedAt: '2026-09-23T00:00:00.000Z' })
  const ready = first.work_ready[0]
  const second = await advanceExecutionControl({ runDir: files.runDir,
    observedAt: '2026-09-23T00:00:30.000Z' })
  expect(second.work_ready[0]).toMatchObject({ aux_id: ready.aux_id, generation: 1 })
  const marked = cli(['mark-auxiliary-dispatched', files.runDir, '--aux-id', ready.aux_id,
    '--attempt', '1', '--subagent', 'qa-scenario-executor', '--manifest-path', ready.manifest_path])
  expect(marked.status, marked.stderr).toBe(0)
  return ready
}

describe('readiness gate integration', () => {
  it('holds matching planned work from freeze through readiness completion and releases only after exact current oracle pass',
    { timeout: TWO_SPAWN_BUDGET_MS }, async () => {
    const files = await fixture()
    await expect(assertUnitAdmission(files.runDir, 'A')).rejects.toThrow('PREREQUISITE_HELD')
    await expect(assertUnitAdmission(files.runDir, 'B')).rejects.toThrow('PREREQUISITE_HELD')
    await expect(assertUnitAdmission(files.runDir, 'D')).resolves.toBeUndefined()
    const ready = await prepareAndMark(files)
    const evidenceRef = `auxiliary/${ready.aux_id}/attempts/1/evidence/probe.json`
    await mkdir(join(files.runDir, 'auxiliary', ready.aux_id, 'attempts', '1', 'evidence'), { recursive: true })
    await json(join(files.runDir, evidenceRef), { observed: true })
    const now = Date.now()
    await json(ready.output_path, { schema_version: 'qbt-auxiliary-result/v1', run_id: 'run-ready',
      aux_id: ready.aux_id, generation: 1, proposal_digest: ready.proposal_digest,
      source_fingerprint: ready.source_fingerprint, scope: ready.scope, reset_epoch: 'epoch-1',
      outcome: 'passed', oracle: probe.oracle, observations: [{ summary: 'exists' }],
      evidence_refs: [evidenceRef], started_at: new Date(now - 1000).toISOString(),
      finished_at: new Date(now).toISOString(), active_seconds: 1, usage: null,
      usage_provenance: 'unavailable' })
    const committed = cli(['commit-auxiliary', files.runDir, '--aux-id', ready.aux_id,
      '--attempt', '1', '--result-file', ready.output_path])
    expect(committed.status, committed.stderr).toBe(0)
    await expect(assertUnitAdmission(files.runDir, 'A')).resolves.toBeUndefined()
    await expect(assertUnitAdmission(files.runDir, 'B')).resolves.toBeUndefined()
    expect((await advanceExecutionControl({ runDir: files.runDir,
      observedAt: '2026-09-23T00:01:00.000Z' })).work_ready).toEqual([])
  })

  it('reuses one readiness auxiliary across ticks and leaves independent prerequisite domains runnable', async () => {
    const files = await fixture('observe')
    const decision = await filterUnitsByScopedAdmission(files.runDir,
      files.units.map((unit) => ({ id: unit.unit_id })))
    expect(decision.held).toEqual([])
    expect(decision.admitted.map((unit) => unit.id)).toEqual(['A', 'B', 'D'])
    const first = await advanceExecutionControl({ runDir: files.runDir,
      observedAt: '2026-09-23T00:00:00.000Z' })
    const second = await advanceExecutionControl({ runDir: files.runDir,
      observedAt: '2026-09-23T00:00:30.000Z' })
    expect(first.work_ready).toHaveLength(1)
    expect(second.work_ready[0]).toMatchObject({ aux_id: first.work_ready[0].aux_id, generation: 1 })
  })

  it('applies an existing earlier run budget to auxiliary reservation and preserves unavailable when no authority exists', async () => {
    const deadline = new Date(Date.now() + 60_000).toISOString()
    const bounded = await fixture('enforce', deadline)
    const ready = (await advanceExecutionControl({ runDir: bounded.runDir })).work_ready[0]
    const attempt = JSON.parse(await readFile(join(bounded.runDir, 'auxiliary', ready.aux_id,
      'attempts', '1', 'attempt.json'), 'utf8'))
    expect(attempt.deadline).toBe(deadline)
    expect(attempt.budget_provenance.overall_run_budget).toMatchObject({ source: 'run.json.deadline' })
    const unbounded = await fixture()
    const other = (await advanceExecutionControl({ runDir: unbounded.runDir })).work_ready[0]
    expect(JSON.parse(await readFile(join(unbounded.runDir, 'auxiliary', other.aux_id,
      'attempts', '1', 'attempt.json'), 'utf8')).budget_provenance.overall_run_budget).toBe('unavailable')
  })

  it('confines auxiliary evidence beneath the exact auxiliary attempt container',
    { timeout: TWO_SPAWN_BUDGET_MS }, async () => {
    const files = await fixture()
    const ready = await prepareAndMark(files)
    await mkdir(join(files.runDir, 'evidence'), { recursive: true })
    await json(join(files.runDir, 'evidence', 'outside.json'), { observed: true })
    const now = Date.now()
    await json(ready.output_path, { schema_version: 'qbt-auxiliary-result/v1', run_id: 'run-ready',
      aux_id: ready.aux_id, generation: 1, proposal_digest: ready.proposal_digest,
      source_fingerprint: ready.source_fingerprint, scope: ready.scope, reset_epoch: 'epoch-1',
      outcome: 'passed', oracle: probe.oracle, observations: [], evidence_refs: ['evidence/outside.json'],
      started_at: new Date(now - 1000).toISOString(), finished_at: new Date(now).toISOString(),
      active_seconds: 1, usage: null, usage_provenance: 'unavailable' })
    expect(cli(['commit-auxiliary', files.runDir, '--aux-id', ready.aux_id,
      '--attempt', '1', '--result-file', ready.output_path]).stderr)
      .toContain('AUXILIARY_EVIDENCE_INVALID')
  })

  it('keeps failed readiness held and emits one bounded diagnosis without duplicate effects',
    { timeout: THREE_SPAWN_BUDGET_MS }, async () => {
    const files = await fixture()
    const ready = await prepareAndMark(files)
    const evidenceRef = `auxiliary/${ready.aux_id}/attempts/1/evidence/failure.json`
    await mkdir(join(files.runDir, 'auxiliary', ready.aux_id, 'attempts', '1', 'evidence'), { recursive: true })
    await json(join(files.runDir, evidenceRef), { observed: false })
    const now = Date.now()
    await json(ready.output_path, { schema_version: 'qbt-auxiliary-result/v1', run_id: 'run-ready',
      aux_id: ready.aux_id, generation: 1, proposal_digest: ready.proposal_digest,
      source_fingerprint: ready.source_fingerprint, scope: ready.scope, reset_epoch: 'epoch-1',
      outcome: 'failed', observations: [{ summary: 'absent' }], evidence_refs: [evidenceRef],
      started_at: new Date(now - 1000).toISOString(), finished_at: new Date(now).toISOString(),
      active_seconds: 1, usage: null, usage_provenance: 'unavailable' })
    const commit = () => cli(['commit-auxiliary', files.runDir, '--aux-id', ready.aux_id,
      '--attempt', '1', '--result-file', ready.output_path])
    expect(commit().status).toBe(0); expect(commit().status).toBe(0)
    await expect(assertUnitAdmission(files.runDir, 'A')).rejects.toThrow('PREREQUISITE_HELD')
    await expect(assertUnitAdmission(files.runDir, 'D')).resolves.toBeUndefined()
    const control = await advanceExecutionControl({ runDir: files.runDir })
    expect(control.work_ready).toHaveLength(1)
    expect(control.work_ready[0].dispatch_request.dispatch.args.task).toContain('diagnosis')
    const effects = (await readControllerEvents(files.runDir))
      .filter((event) => event.type === 'prerequisite_readiness_failed')
    expect(effects).toHaveLength(1)
  })
})
