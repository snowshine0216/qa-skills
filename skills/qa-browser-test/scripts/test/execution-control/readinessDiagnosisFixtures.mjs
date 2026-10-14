import { mkdtemp, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { commitExecutionPolicy } from '../../lib/execution-control/policyRepository.mjs'
import { runControlTick } from '../../lib/execution-control/controlTick.mjs'
import { dispatchAuxiliaryWork } from '../../lib/execution-control/auxiliaryLifecycle.mjs'
import { markAuxiliaryDispatchedCli } from '../../lib/execution-control/auxiliaryCli.mjs'
import { commitAuxiliaryResult } from '../../lib/execution-control/auxiliaryCommit.mjs'
import { appendEvent } from '../../lib/unit-commit/eventsLogger.mjs'
import { json, scope } from '../dispatch-control/diagnosisRestartFixtures.mjs'

export { scope }
export const observedAt = new Date().toISOString()
export const probe = { steps: ['Open F'], oracle: { kind: 'exists', expected: true },
  required_evidence: ['fixture'], reset_recipe: ['close'] }
export const requirement = (id) => ({ prerequisite_id: id, scope, reset_epoch: 'epoch-1',
  cause_class: 'unresolved', readiness_probe: probe })
export const readReservation = (runDir, work) => readFile(join(runDir, 'auxiliary', work.aux_id,
  'attempts', String(work.generation), 'attempt.json'), 'utf8')

export async function readinessDiagnosisFixture() {
  const runDir = await mkdtemp(join(tmpdir(), 'qbt-readiness-diagnosis-'))
  const deadline = new Date(Date.now() + 120_000).toISOString()
  const units = [{ unit_id: 'A', requires: [requirement('P1')] },
    { unit_id: 'B', requires: [requirement('P2')] }, { unit_id: 'D', requires: [] }]
  const manifest = { coverage_contract_version: 3, plan_sha256: 'plan', units }
  const digest = sha256Bytes(canonicalLeanJson(manifest))
  await json(join(runDir, 'run.json'), { run_id: 'readiness-join', deadline })
  await json(join(runDir, 'coverage_execution_manifest.json'), manifest)
  await commitExecutionPolicy({ runDir,
    policy: { schema_version: 'qbt-execution-policy/v1', run_id: 'readiness-join', mode: 'enforce',
      plan_digest: 'plan', manifest_digest: digest },
    bindings: { schema_version: 'qbt-prerequisite-bindings/v1', plan_digest: 'plan',
      manifest_digest: digest, bindings: units } })
  const initial = await runControlTick({ runDir, observedAt })
  const first = await dispatchAuxiliaryWork(runDir, initial.auxiliary_requests[0])
  await finishReadiness(runDir, first, 'failed')
  const second = await dispatchAuxiliaryWork(runDir, initial.auxiliary_requests[1])
  await markAuxiliaryDispatchedCli({ runDir, auxId: second.aux_id, attempt: second.generation,
    subagent: 'qa-scenario-executor', manifestPath: second.manifest_path })
  await appendEvent(runDir, { kind: 'scenario_start', stage: 'execution', id: 'D',
    scenario_id: 'D', attempt: 1, timestamp: observedAt })
  return { runDir, digest, first, second, deadline }
}

export async function finishReadiness(runDir, work, outcome) {
  if (JSON.parse(await readReservation(runDir, work)).status === 'reserved') {
    await markAuxiliaryDispatchedCli({ runDir, auxId: work.aux_id, attempt: work.generation,
      subagent: 'qa-scenario-executor', manifestPath: work.manifest_path })
  }
  const evidence = `auxiliary/${work.aux_id}/attempts/${work.generation}/evidence/probe.json`
  await json(join(runDir, evidence), { observed: outcome === 'passed' })
  const now = Date.now()
  await json(work.output_path, { schema_version: 'qbt-auxiliary-result/v1', run_id: 'readiness-join',
    aux_id: work.aux_id, generation: work.generation, proposal_digest: work.proposal_digest,
    source_fingerprint: work.source_fingerprint, scope: work.scope, reset_epoch: 'epoch-1',
    outcome, oracle: probe.oracle, observations: [], evidence_refs: [evidence],
    started_at: new Date(now - 1000).toISOString(), finished_at: new Date(now).toISOString(),
    active_seconds: 1, usage: null, usage_provenance: 'unavailable' })
  return commitAuxiliaryResult({ runDir, auxId: work.aux_id, generation: work.generation,
    resultFile: work.output_path })
}

export function advanceRestart(runDir, hook) {
  const source = `import { advanceExecutionControl } from ${JSON.stringify(
    new URL('../../lib/dispatch-control/executionControlAdvance.mjs', import.meta.url).href)};
    const [runDir, observedAt, hook] = process.argv.slice(1);
    const result = await advanceExecutionControl({ runDir, observedAt,
      ...(hook ? { [hook]: () => process.exit(73) } : {}) });
    console.log(JSON.stringify(result));`
  const result = spawnSync(process.execPath, ['--input-type=module', '-e', source,
    runDir, observedAt, ...(hook ? [hook] : [])], { encoding: 'utf8', timeout: 10_000 })
  if (result.error) throw result.error
  return { status: result.status, result: result.status === 0
    ? JSON.parse(result.stdout.trim()) : null, stderr: result.stderr }
}
