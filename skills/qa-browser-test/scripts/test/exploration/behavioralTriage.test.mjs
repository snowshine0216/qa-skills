import { afterEach, describe, expect, it } from 'vitest'
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { canonicalResultSha256 } from '../../lib/unit-commit/currentGenerationFence.mjs'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { computeBehavioralFingerprint } from '../../lib/defect-detection/defectFingerprint.mjs'
import {
  confirmBehavioralFinding, runBehavioralTriage,
} from '../../lib/exploration/behavioralTriage.mjs'
import { runCandidateTriage } from '../../lib/defect-detection/candidateTriageRun.mjs'
const roots = []
const scope = { environment_build: 'build-17', account: 'mstr1', prerequisite_ids: ['fixture-7'] }
const requires = [{ prerequisite_id: 'fixture-7', scope: { environment_build: 'build-17' } }]
const frozenManifest = { coverage_contract_version: 3, plan_sha256: 'plan',
  units: [{ unit_id: 'scenario-01', requires }] }
const fingerprint = sha256Bytes(canonicalLeanJson(frozenManifest))
function candidate(overrides = {}) {
  return {
    schema_version: 'qbt-behavioral-candidate/v1', source: 'assertion',
    oracle: { description: 'Saving keeps the selector targeted', source_ref: 'spec.md#save' },
    expected_behavior: 'Selector remains targeted after save',
    observed_behavior: 'Selector targets every element after save',
    reproduction_steps: ['Open dashboard', 'Save dossier'],
    evidence_refs: ['scenarios/scenario-01/screenshots/after.png'],
    execution: { run_id: 'run-1', unit_kind: 'scenario', unit_id: 'scenario-01',
      generation: 1, source_fingerprint: fingerprint },
    scope, confirmation: 'candidate', ...overrides,
  }
}
function makeRun() {
  const runDir = mkdtempSync(join(tmpdir(), 'btri-'))
  roots.push(runDir)
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({ run_id: 'run-1' }))
  return runDir
}
function writeJson(path, value) {
  mkdirSync(join(path, '..'), { recursive: true })
  writeFileSync(path, `${JSON.stringify(value)}\n`)
}
function commitScenario(runDir, result, { terminal = true } = {}) {
  const root = join(runDir, 'scenarios', 'scenario-01')
  writeJson(join(root, 'result.json'), result)
  writeJson(join(root, 'meta.json'), { scenario_id: 'scenario-01', attempt: 1 })
  writeJson(join(root, 'screenshots', 'after.png'), { image: true })
  if (terminal) writeFileSync(join(runDir, 'events.jsonl'), `${JSON.stringify({
    kind: 'scenario_end', stage: 'execution', scenario_id: 'scenario-01', attempt: 1,
    canonical_result_sha256: canonicalResultSha256(result),
  })}\n`)
}
function writeScenarioAuthority(runDir, authoritativeScope = scope) {
  const boundRequires = authoritativeScope.prerequisite_ids.map((prerequisite_id) => ({
    prerequisite_id, scope: { environment_build: authoritativeScope.environment_build },
  }))
  const manifest = { ...frozenManifest,
    units: [{ unit_id: 'scenario-01', requires: boundRequires }] }
  const manifestDigest = sha256Bytes(canonicalLeanJson(manifest))
  const policy = { schema_version: 'qbt-execution-policy/v1', run_id: 'run-1', mode: 'enforce',
    plan_digest: 'plan', manifest_digest: manifestDigest, budgets: {} }
  const bindings = { schema_version: 'qbt-prerequisite-bindings/v1', plan_digest: 'plan',
    manifest_digest: manifestDigest, bindings: [{ unit_id: 'scenario-01', requires: boundRequires }] }
  const policyPath = join(runDir, 'context', 'policy.json')
  const bindingsPath = join(runDir, 'context', 'bindings.json')
  writeJson(policyPath, policy)
  writeJson(bindingsPath, bindings)
  writeJson(join(runDir, 'coverage_execution_manifest.json'), manifest)
  writeJson(join(runDir, 'context', 'execution_policy_commit.json'), {
    schema_version: 'qbt-execution-policy-commit/v1', status: 'committed',
    policy_digest: sha256Bytes(canonicalLeanJson(policy)),
    bindings_digest: sha256Bytes(canonicalLeanJson(bindings)), policy_path: policyPath, bindings_path: bindingsPath,
  })
  writeJson(join(runDir, 'dispatch', 'stage_pool_requests.json'), [{
    stage: 'execution', unit_kind: 'scenario', unit_id: 'scenario-01', generation: 1,
    account_username: authoritativeScope.account,
  }])
}
function commitAuxiliary(runDir) {
  const auxId = `aux-${'b'.repeat(64)}`
  const evidenceRef = `auxiliary/${auxId}/attempts/1/evidence/after.json`
  const auxiliary = candidate({
    source: 'exploration', evidence_refs: [evidenceRef],
    execution: { run_id: 'run-1', unit_kind: 'auxiliary', unit_id: auxId,
      generation: 1, source_fingerprint: fingerprint },
  })
  const result = { schema_version: 'qbt-auxiliary-result/v1', run_id: 'run-1', aux_id: auxId,
    generation: 1, outcome: 'failed', behavioral_candidates: [auxiliary] }
  writeJson(join(runDir, 'auxiliary', auxId, 'manifest.json'), {
    schema_version: 'qbt-auxiliary/v1', run_id: 'run-1', aux_id: auxId,
    source_fingerprint: fingerprint, scope,
  })
  writeJson(join(runDir, 'auxiliary', auxId, 'result.json'), result)
  writeJson(join(runDir, evidenceRef), { observed: 'untargeted' })
  writeJson(join(runDir, 'auxiliary', auxId, 'attempts', '1', 'terminal_actor_receipt.json'), {
    schema_version: 'qbt-auxiliary-terminal-receipt/v1', aux_id: auxId,
    generation: 1, outcome: 'failed', canonical_result_sha256: canonicalResultSha256(result),
  })
  return auxiliary
}
afterEach(() => roots.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true })))
describe('Stage 8 behavioral store', () => {
  it('scans only committed scenario and admitted auxiliary outcomes and is restart-idempotent', async () => {
    const runDir = makeRun()
    const scenario = candidate()
    writeScenarioAuthority(runDir)
    commitScenario(runDir, { scenario_id: 'scenario-01', status: 'fail', behavioral_candidates: [scenario] })
    const auxiliary = commitAuxiliary(runDir)

    const first = await runBehavioralTriage({ runDir, now: () => '2026-09-24T01:00:00.000Z' })
    const firstBytes = readFileSync(join(runDir, 'behavioral_findings.jsonl'), 'utf8')
    const second = await runBehavioralTriage({ runDir, now: () => '2026-09-24T02:00:00.000Z' })

    expect(first).toMatchObject({ written: true, findingCount: 1, rejectedCount: 0 })
    expect(second).toMatchObject({ findingCount: 1, appendedCount: 0 })
    expect(readFileSync(join(runDir, 'behavioral_findings.jsonl'), 'utf8')).toBe(firstBytes)
    const finding = JSON.parse(firstBytes.trim())
    expect(finding.occurrences).toBe(2)
    expect(finding.sources.map((source) => source.execution)).toEqual([
      scenario.execution, auxiliary.execution,
    ])
  })

  it('rejects an uncommitted source and marks missing candidate evidence inconclusive', async () => {
    const uncommitted = makeRun()
    commitScenario(uncommitted, {
      scenario_id: 'scenario-01', status: 'fail', behavioral_candidates: [candidate()],
    }, { terminal: false })
    const rejected = await runBehavioralTriage({ runDir: uncommitted })
    expect(rejected).toMatchObject({ written: false, rejectedCount: 1 })
    expect(existsSync(join(uncommitted, 'behavioral_findings.jsonl'))).toBe(false)

    const missingEvidence = makeRun()
    writeScenarioAuthority(missingEvidence)
    const result = { scenario_id: 'scenario-01', status: 'fail', behavioral_candidates: [candidate()] }
    commitScenario(missingEvidence, result)
    rmSync(join(missingEvidence, 'scenarios', 'scenario-01', 'screenshots', 'after.png'))
    const inconclusive = await runBehavioralTriage({ runDir: missingEvidence })
    const finding = JSON.parse(readFileSync(join(missingEvidence, 'behavioral_findings.jsonl'), 'utf8').trim())
    expect(inconclusive.inconclusiveCount).toBe(1)
    expect(finding).toMatchObject({ confirmation: 'inconclusive', disposition_reason: 'evidence_missing' })

    writeJson(join(missingEvidence, 'scenarios', 'scenario-01', 'screenshots', 'after.png'),
      { image: true })
    const recovered = await runBehavioralTriage({ runDir: missingEvidence })
    const records = readFileSync(join(missingEvidence, 'behavioral_findings.jsonl'), 'utf8')
      .trim().split('\n').map(JSON.parse)
    expect(recovered).toMatchObject({ appendedCount: 1, inconclusiveCount: 0 })
    expect(records).toHaveLength(2)
    expect(records.at(-1)).toMatchObject({ confirmation: 'candidate' })
      expect(records.at(-1)).not.toHaveProperty('disposition_reason')
  })

  it('downgrades a canonical scenario candidate changed to a foreign run', async () => {
    const runDir = makeRun()
    writeScenarioAuthority(runDir)
    const original = candidate()
    commitScenario(runDir, { scenario_id: 'scenario-01', status: 'fail',
      behavioral_candidates: [original] })
    await runBehavioralTriage({ runDir })
    const foreign = candidate({ execution: { ...original.execution, run_id: 'run-elsewhere' } })
    const changed = { scenario_id: 'scenario-01', status: 'fail', behavioral_candidates: [foreign] }
    writeJson(join(runDir, 'scenarios', 'scenario-01', 'result.json'), changed)
    writeFileSync(join(runDir, 'events.jsonl'), `${JSON.stringify({
      kind: 'scenario_end', stage: 'execution', scenario_id: 'scenario-01', attempt: 1,
      canonical_result_sha256: canonicalResultSha256(changed),
    })}\n`)

    const summary = await runBehavioralTriage({ runDir })
    const latest = readFileSync(join(runDir, 'behavioral_findings.jsonl'), 'utf8')
      .trim().split('\n').map(JSON.parse).at(-1)

    expect(summary).toMatchObject({ written: true, findingCount: 1, appendedCount: 1,
      inconclusiveCount: 1, rejectedCount: 1,
      failures: [expect.objectContaining({ code: 'BEHAVIORAL_CANDIDATE_MALFORMED' })] })
    expect(latest).toMatchObject({ confirmation: 'inconclusive',
      disposition_reason: 'source_authority_invalid', sources: [expect.objectContaining({
        execution: original.execution, source_authority_state: 'invalid',
      })] })
  })

  it('rejects malformed behavioral evidence without publishing a finding', async () => {
    const runDir = makeRun()
    writeScenarioAuthority(runDir)
    const result = { scenario_id: 'scenario-01', status: 'fail',
      behavioral_candidates: [candidate({ oracle: null })] }
    commitScenario(runDir, result)

    const summary = await runBehavioralTriage({ runDir })

    expect(summary).toMatchObject({ written: false, findingCount: 0, rejectedCount: 1 })
    expect(summary.failures[0]).toMatchObject({ code: 'BEHAVIORAL_CANDIDATE_MALFORMED' })
  })

  it('uses frozen authority for scenario scope and makes a forged claim inconclusive', async () => {
    const runDir = makeRun()
    writeScenarioAuthority(runDir)
    const forged = candidate({ scope: { ...scope, account: 'forged-account' } })
    commitScenario(runDir, {
      scenario_id: 'scenario-01', status: 'fail', behavioral_candidates: [forged],
    })

    await runBehavioralTriage({ runDir })

    const finding = JSON.parse(readFileSync(join(runDir, 'behavioral_findings.jsonl'), 'utf8').trim())
    expect(finding).toMatchObject({ scope, claimed_scope: forged.scope,
      confirmation: 'inconclusive', disposition_reason: 'scope_authority_mismatch' })
    expect(finding.fingerprint).toBe(computeBehavioralFingerprint(forged, scope))
    expect(confirmBehavioralFinding(finding, { authored_by: 'parent', reproduced: true,
      evidence_refs: ['confirmations/clean.json'], source_ref: 'repro.md#baseline' }).confirmation)
      .toBe('inconclusive')
  })

  it('runs beside C3 without changing product_defects.jsonl behavior', async () => {
    const runDir = makeRun()
    const result = { scenario_id: 'scenario-01', status: 'fail',
      behavioral_candidates: [candidate()],
      defect_candidates: [{ channel: 'network', level: 'error', url: 'https://env/app.js',
        status: 404, message: 'missing', ts: 1 }] }
    commitScenario(runDir, result)
    writeScenarioAuthority(runDir)

    const summary = await runCandidateTriage({ runDir, now: () => '2026-09-24T01:00:00.000Z' })

    expect(summary).toMatchObject({ defectCount: 1, behavioralFindingCount: 1 })
    expect(readFileSync(join(runDir, 'product_defects.jsonl'), 'utf8')).toContain('https://env/app.js')
    expect(readFileSync(join(runDir, 'behavioral_findings.jsonl'), 'utf8')).toContain('qbt-behavioral-finding/v1')
  })
})
