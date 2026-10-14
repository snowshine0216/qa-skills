import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { canonicalLeanJson, sha256Bytes } from '../../../../../../lib/canonical-json.mjs'
import { canonicalResultSha256 } from '../../../lib/unit-commit/currentGenerationFence.mjs'
import { commitPlannedActiveReceipt, freezePlannedResult } from '../../../lib/unit-commit/plannedActiveReceipt.mjs'
import { cli as runStageCli } from '../../execution-control/fixtures/policyAuthorityFixture.mjs'

export const baseScope = {
  environment_build: 'build-17', account: 'account-new', prerequisite_ids: ['fixture-7'],
}
const defaultRequires = [{ prerequisite_id: 'fixture-7',
  scope: { environment_build: 'build-17' } }]
export const scenarioManifest = ({ requires = defaultRequires, version = 3,
  includeRequires = true, includePlanDigest = true, units } = {}) => {
  const unit = version === 2 ? { id: 'scenario-01', source_scenario_id: 'scenario-01' }
    : { unit_id: 'scenario-01' }
  const shapedUnit = includeRequires ? { ...unit, requires } : unit
  const manifestUnits = units ?? [shapedUnit]
  return { ...(version === 3 ? { coverage_contract_version: 3 }
    : version === 2 ? { coverage_contract_version: 2 } : {}),
  ...(includePlanDigest ? { plan_sha256: 'plan' } : {}),
  ...(version === 2 ? { execution_units: manifestUnits } : { units: manifestUnits }) }
}
const frozenManifest = (requires = defaultRequires, version = 3) => scenarioManifest({ requires, version })
export const sourceFingerprint = sha256Bytes(canonicalLeanJson(frozenManifest()))
export const sourceFingerprintFor = (requires, version = 3) => sha256Bytes(canonicalLeanJson(frozenManifest(requires, version)))

export function writeJson(path, value) {
  mkdirSync(join(path, '..'), { recursive: true })
  writeFileSync(path, `${JSON.stringify(value)}\n`)
}

export function candidate({ generation = 2, scope = baseScope, unitKind = 'scenario',
  unitId = 'scenario-01', evidenceRef, fingerprint = sourceFingerprint, ...overrides } = {}) {
  const ref = evidenceRef ?? `scenarios/${unitId}/screenshots/after.png`
  return {
    schema_version: 'qbt-behavioral-candidate/v1', source: 'assertion',
    oracle: { description: 'Save persists', source_ref: 'spec.md#save' },
    expected_behavior: 'Save persists', observed_behavior: 'Save resets',
    reproduction_steps: ['Save', 'Reopen'], evidence_refs: [ref],
    execution: { run_id: 'run-1', unit_kind: unitKind, unit_id: unitId,
      generation, source_fingerprint: fingerprint },
    scope, confirmation: 'candidate', ...overrides,
  }
}

export function writePolicy(runDir, { requires = defaultRequires, manifestVersion = 3,
  manifest = frozenManifest(requires, manifestVersion), planDigest } = {}) {
  const manifestDigest = sha256Bytes(canonicalLeanJson(manifest))
  const committedPlanDigest = planDigest ?? manifest.plan_sha256 ?? manifest.source_sha256 ?? manifestDigest
  const policy = { schema_version: 'qbt-execution-policy/v1', run_id: 'run-1', mode: 'enforce',
    plan_digest: committedPlanDigest, manifest_digest: manifestDigest, budgets: {} }
  const bindings = { schema_version: 'qbt-prerequisite-bindings/v1', plan_digest: committedPlanDigest,
    manifest_digest: manifestDigest, bindings: [{ unit_id: 'scenario-01', requires }] }
  const policyPath = join(runDir, 'context', 'policy.json')
  const bindingsPath = join(runDir, 'context', 'bindings.json')
  writeJson(policyPath, policy)
  writeJson(bindingsPath, bindings)
  writeJson(join(runDir, 'coverage_execution_manifest.json'), manifest)
  if (manifest.coverage_contract_version === 2) {
    writeJson(join(runDir, 'task.json'), { scenarios: [{ id: 'scenario-01', requires }] })
  }
  const adoption = runStageCli(runDir, 'adopt-execution-policy',
    '--policy-file', policyPath, '--bindings-file', bindingsPath)
  if (adoption.status !== 0) throw new Error(adoption.stderr || 'policy adoption failed')
}

export function commitScenario(runDir, behavioralCandidate, { stage = 'execution',
  dispatches, requires, manifestVersion = 3, manifest, planDigest } = {}) {
  const behavioralCandidates = Array.isArray(behavioralCandidate)
    ? behavioralCandidate : [behavioralCandidate]
  const primaryCandidate = behavioralCandidates[0]
  writeJson(join(runDir, 'run.json'), { run_id: 'run-1' })
  writePolicy(runDir, { requires, manifestVersion, manifest, planDigest })
  const result = { scenario_id: 'scenario-01', status: 'fail', behavioral_candidates: behavioralCandidates }
  writeJson(join(runDir, 'scenarios', 'scenario-01', 'result.json'), result)
  writeJson(join(runDir, 'scenarios', 'scenario-01', 'meta.json'), {
    scenario_id: 'scenario-01', attempt: primaryCandidate.execution.generation,
  })
  behavioralCandidates.forEach((item) => writeJson(join(runDir, item.evidence_refs[0]), { observed: 'reset' }))
  writeFileSync(join(runDir, 'events.jsonl'), `${JSON.stringify({
    kind: 'scenario_end', stage: 'execution', scenario_id: 'scenario-01',
    attempt: primaryCandidate.execution.generation,
    canonical_result_sha256: canonicalResultSha256(result),
  })}\n`)
  writeJson(join(runDir, 'dispatch', 'stage_pool_requests.json'), dispatches ?? [{
    stage, unit_kind: 'scenario', unit_id: 'scenario-01',
    generation: primaryCandidate.execution.generation, account_username: primaryCandidate.scope.account,
  }])
  return result
}

const readJsonSync = (path, fallback) => existsSync(path)
  ? JSON.parse(readFileSync(path, 'utf8')) : fallback

export async function commitFrozenScenarioAttempt(runDir, {
  generation, behavioralCandidates, status = 'fail', stage = 'execution',
} = {}) {
  writeJson(join(runDir, 'run.json'), { run_id: 'run-1' })
  writePolicy(runDir)
  const result = { scenario_id: 'scenario-01', status,
    ...(behavioralCandidates === undefined ? {} : { behavioral_candidates: behavioralCandidates }) }
  writeJson(join(runDir, 'scenarios', 'scenario-01', 'result.json'), result)
  writeJson(join(runDir, 'scenarios', 'scenario-01', 'meta.json'), {
    scenario_id: 'scenario-01', attempt: generation,
  })
  ;(behavioralCandidates ?? []).forEach((item) => writeJson(
    join(runDir, item.evidence_refs[0]), { observed: 'reset' }))
  const frozen = await freezePlannedResult({ runDir, kind: 'scenario',
    unitId: 'scenario-01', generation, result })
  const terminalEvent = { kind: 'scenario_end', stage, scenario_id: 'scenario-01',
    attempt: generation, canonical_result_sha256: frozen.resultDigest }
  const eventsPath = join(runDir, 'events.jsonl')
  const priorEvents = existsSync(eventsPath) ? readFileSync(eventsPath, 'utf8') : ''
  writeFileSync(eventsPath, `${priorEvents}${JSON.stringify(terminalEvent)}\n`)
  const dispatchPath = join(runDir, 'dispatch', 'stage_pool_requests.json')
  const dispatches = readJsonSync(dispatchPath, [])
  writeJson(dispatchPath, [...dispatches, { stage: 'execution', unit_kind: 'scenario',
    unit_id: 'scenario-01', generation, account_username: baseScope.account }])
  await commitPlannedActiveReceipt({ runDir, kind: 'scenario', unitId: 'scenario-01',
    generation, frozenResult: result, resultDigest: frozen.resultDigest,
    terminalEvent, meta: { timing_source: 'unavailable' } })
  return { result, resultPath: frozen.path, terminalEvent }
}

export function commitAuxiliary(runDir, { original, current = original, manifestRunId = 'run-1',
  resultRunId = 'run-1' } = {}) {
  const auxId = original.execution.unit_id
  const root = join(runDir, 'auxiliary', auxId)
  const originalResult = { schema_version: 'qbt-auxiliary-result/v1', run_id: resultRunId, aux_id: auxId,
    generation: 1, outcome: 'failed', behavioral_candidates: [original] }
  const currentResult = { ...originalResult, behavioral_candidates: [current] }
  writeJson(join(root, 'manifest.json'), { schema_version: 'qbt-auxiliary/v1', run_id: manifestRunId,
    aux_id: auxId, source_fingerprint: sourceFingerprint, scope: baseScope })
  writeJson(join(root, 'result.json'), currentResult)
  writeJson(join(runDir, current.evidence_refs[0]), { observed: 'reset' })
  writeJson(join(root, 'attempts', '1', 'terminal_actor_receipt.json'), {
    schema_version: 'qbt-auxiliary-terminal-receipt/v1', aux_id: auxId, generation: 1,
    outcome: 'failed', canonical_result_sha256: canonicalResultSha256(originalResult),
  })
}
