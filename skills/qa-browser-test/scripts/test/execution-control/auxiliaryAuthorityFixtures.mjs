import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { auxiliaryProposalDigest } from '../../lib/execution-control/auxiliaryIdentity.mjs'
import { dispatchAuxiliaryWork } from '../../lib/execution-control/auxiliaryLifecycle.mjs'
import { markAuxiliaryDispatchedCli } from '../../lib/execution-control/auxiliaryCli.mjs'
import { commitAuxiliaryResult } from '../../lib/execution-control/auxiliaryCommit.mjs'
import { commitExecutionPolicy } from '../../lib/execution-control/policyRepository.mjs'

export const json = async (path, value) => {
  await mkdir(join(path, '..'), { recursive: true })
  await writeFile(path, JSON.stringify(value))
}
export const read = async (path) => JSON.parse(await readFile(path, 'utf8'))
export const attemptPath = (runDir, prepared) => join(runDir, 'auxiliary', prepared.aux_id,
  'attempts', String(prepared.generation), 'attempt.json')
export const receiptPath = (runDir, prepared) => join(runDir, 'auxiliary', prepared.aux_id,
  'attempts', String(prepared.generation), 'terminal_actor_receipt.json')
export const scope = { environment_build: 'env@1', surface: 'library', fixture_id: 'F' }
export const approvedProbe = { steps: ['Count columns'], oracle: { kind: 'column_count', expected: 10 },
  required_evidence: ['column count'], reset_recipe: ['close'] }
export const proposal = (overrides = {}) => {
  const envelope = { schema_version: 'qbt-auxiliary/v1', run_id: 'authority-test', subtype: 'diagnosis',
    scope, reset_epoch: 'epoch-1', parent_planned_ids: ['S-1'], body: approvedProbe,
    budgets: { max_active_seconds: 300, max_attempts: 2 }, lease_requirements: {}, ...overrides }
  return { ...envelope, proposal_digest: auxiliaryProposalDigest(envelope) }
}
export async function fixture({ policy = false, run = {} } = {}) {
  const runDir = await mkdtemp(join(tmpdir(), 'qbt-authority-'))
  await json(join(runDir, 'run.json'), { run_id: 'authority-test', ...run })
  if (policy) await installPolicy(runDir)
  return runDir
}
export async function installPolicy(runDir, requirements = null) {
  const requires = requirements ?? [{ prerequisite_id: 'fixture-F', scope, reset_epoch: 'epoch-1',
    readiness_probe: approvedProbe }]
  const manifest = { coverage_contract_version: 3, plan_sha256: 'plan',
    units: [{ unit_id: 'S-1', requires }] }
  await json(join(runDir, 'coverage_execution_manifest.json'), manifest)
  const digest = sha256Bytes(canonicalLeanJson(manifest))
  return commitExecutionPolicy({ runDir,
    policy: { schema_version: 'qbt-execution-policy/v1', run_id: 'authority-test', mode: 'enforce',
      plan_digest: 'plan', manifest_digest: digest },
    bindings: { schema_version: 'qbt-prerequisite-bindings/v1', plan_digest: 'plan',
      manifest_digest: digest, bindings: [{ unit_id: 'S-1', requires }] } })
}
export const prepare = (runDir, input = proposal()) => dispatchAuxiliaryWork(runDir, input)
export async function terminal(runDir, prepared, activeSeconds = 200, overrides = {}) {
  await markAuxiliaryDispatchedCli({ runDir, auxId: prepared.aux_id, attempt: prepared.generation,
    subagent: 'qa-scenario-executor', manifestPath: prepared.manifest_path })
  const evidenceRef = `auxiliary/${prepared.aux_id}/attempts/${prepared.generation}/evidence/probe.json`
  await json(join(runDir, evidenceRef), { column_count: 10 })
  const now = Date.now(), result = { schema_version: 'qbt-auxiliary-result/v1', run_id: 'authority-test',
    aux_id: prepared.aux_id, generation: prepared.generation, proposal_digest: prepared.proposal_digest,
    source_fingerprint: prepared.source_fingerprint, scope: prepared.scope, reset_epoch: 'epoch-1',
    outcome: 'inconclusive', observations: [], evidence_refs: [evidenceRef],
    started_at: new Date(now - (activeSeconds ?? 1) * 1000).toISOString(),
    finished_at: new Date(now).toISOString(), active_seconds: activeSeconds,
    ...(activeSeconds === null ? { active_seconds_provenance: 'unavailable' } : {}),
    usage: { input_tokens: 1 }, ...overrides }
  await json(prepared.output_path, result)
  return commitAuxiliaryResult({ runDir, auxId: prepared.aux_id,
    generation: prepared.generation, resultFile: prepared.output_path })
}
