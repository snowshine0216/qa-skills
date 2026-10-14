import { afterEach, describe, expect, it } from 'vitest'
import {
  appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { canonicalResultSha256 } from '../../lib/unit-commit/currentGenerationFence.mjs'
import { runCandidateTriage } from '../../lib/defect-detection/candidateTriageRun.mjs'
import { runGithubIssuesStage } from '../../lib/defect-detection/githubIssuesStage.mjs'
import { runFinalReport } from '../../lib/run-reporting/finalReportStage.mjs'
import { defaultTask } from '../../lib/run-context/workflowState.mjs'
import { defaultRun } from '../../lib/run-context/runIdentity.mjs'
import { isSpawnSignal } from '../../lib/pipeline/spawnSignal.mjs'
import { cli as runStageCli } from '../execution-control/fixtures/policyAuthorityFixture.mjs'

const roots = []
const runId = 'behavioral-report-run'
const scope = { environment_build: 'build-17', account: 'mstr1', prerequisite_ids: ['fixture-7'] }
const requirements = [{ prerequisite_id: 'fixture-7',
  scope: { environment_build: 'build-17' } }]

function writeJson(path, value) {
  mkdirSync(join(path, '..'), { recursive: true })
  writeFileSync(path, `${JSON.stringify(value)}\n`)
}

function behavioralCandidate(sourceFingerprint) {
  return {
    schema_version: 'qbt-behavioral-candidate/v1', source: 'assertion',
    oracle: { description: 'Saving keeps the selector targeted', source_ref: 'spec.md#save' },
    expected_behavior: 'Selector remains targeted after save',
    observed_behavior: 'Selector targets every element after save',
    reproduction_steps: ['Open dashboard', 'Save dossier'],
    evidence_refs: ['scenarios/scenario-01/screenshots/after.png'],
    execution: { run_id: runId, unit_kind: 'scenario', unit_id: 'scenario-01',
      generation: 1, source_fingerprint: sourceFingerprint },
    scope, confirmation: 'candidate',
  }
}

function c3Candidate() {
  return { channel: 'network', level: 'error', url: 'https://env.example/app.js', status: 503,
    message: 'Service unavailable while loading grid', ts: 1 }
}

function writeScenarioAuthority(runDir) {
  const manifest = { coverage_contract_version: 2, plan_sha256: 'plan',
    execution_units: [{ id: 'scenario-01', source_scenario_id: 'scenario-01',
      requires: requirements }] }
  const manifestDigest = sha256Bytes(canonicalLeanJson(manifest))
  const policy = { schema_version: 'qbt-execution-policy/v1', run_id: runId, mode: 'enforce',
    plan_digest: 'plan', manifest_digest: manifestDigest, budgets: {} }
  const bindings = { schema_version: 'qbt-prerequisite-bindings/v1', plan_digest: 'plan',
    manifest_digest: manifestDigest,
    bindings: [{ unit_id: 'scenario-01', requires: requirements }] }
  const policyPath = join(runDir, 'context', 'policy.json')
  const bindingsPath = join(runDir, 'context', 'bindings.json')
  writeJson(join(runDir, 'coverage_execution_manifest.json'), manifest)
  writeJson(policyPath, policy)
  writeJson(bindingsPath, bindings)
  const adoption = runStageCli(runDir, 'adopt-execution-policy',
    '--policy-file', policyPath, '--bindings-file', bindingsPath)
  if (adoption.status !== 0) throw new Error(adoption.stderr || 'policy adoption failed')
  writeJson(join(runDir, 'dispatch', 'stage_pool_requests.json'), [{
    stage: 'execution', unit_kind: 'scenario', unit_id: 'scenario-01', generation: 1,
    account_username: 'mstr1',
  }])
  return manifestDigest
}

function makeRun() {
  const runDir = mkdtempSync(join(tmpdir(), 'behavioral-report-'))
  roots.push(runDir)
  const strategyTestRunDir = join(runDir, 'strategy-test')
  mkdirSync(strategyTestRunDir, { recursive: true })
  writeFileSync(join(strategyTestRunDir, 'findings.jsonl'), '')
  const task = defaultTask(runId, join(runDir, 'plan.md'), null, {})
  task.scenarios = [{ id: 'scenario-01', title: 'Selector save', steps_total: 2 }]
  const run = { ...defaultRun(runId), strategy_test_run_dir: strategyTestRunDir,
    pw_session_closed_at: '2026-09-24T00:00:00.000Z' }
  const taskPath = join(runDir, 'task.json')
  const runPath = join(runDir, 'run.json')
  writeJson(taskPath, task)
  writeJson(runPath, run)
  const sourceFingerprint = writeScenarioAuthority(runDir)
  return { runDir, sourceFingerprint, state: { taskPath, runPath, task, run } }
}

function commitScenario(runDir, result) {
  const root = join(runDir, 'scenarios', 'scenario-01')
  writeJson(join(root, 'result.json'), result)
  writeJson(join(root, 'meta.json'), { scenario_id: 'scenario-01', attempt: 1, findings_captured: 0 })
  writeJson(join(root, 'screenshots', 'after.png'), { image: true })
  writeFileSync(join(runDir, 'events.jsonl'), `${JSON.stringify({
    kind: 'scenario_end', stage: 'execution', scenario_id: 'scenario-01', attempt: 1,
    canonical_result_sha256: canonicalResultSha256(result),
  })}\n`)
}

function appendStateVariants(runDir, candidateFinding) {
  const variants = [
    { confirmation: 'confirmed', fingerprint: 'b'.repeat(64), confirmation_evidence: {
      authored_by: 'parent', source_ref: 'repro.md#clean-baseline',
      evidence_refs: ['confirmations/clean.json'], reproduced: true,
    } },
    { confirmation: 'inconclusive', fingerprint: 'c'.repeat(64), disposition_reason: 'oracle_ambiguous' },
    { confirmation: 'disproved', fingerprint: 'd'.repeat(64), disposition_reason: 'clean_baseline_passed',
      disposition_evidence: { authored_by: 'parent', source_ref: 'repro.md#clean-baseline',
        evidence_refs: ['confirmations/clean.json'], reason: 'clean_baseline_passed' } },
  ].map((overrides) => ({ ...candidateFinding, ...overrides }))
  appendFileSync(join(runDir, 'behavioral_findings.jsonl'),
    `${variants.map((item) => JSON.stringify(item)).join('\n')}\n`)
}

afterEach(() => roots.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true })))

describe('behavioral finding reporting boundary', () => {
  it('keeps triaged behavioral findings report-only through Stage 9 and final report', async () => {
    const { runDir, sourceFingerprint, state } = makeRun()
    const result = { scenario_id: 'scenario-01', status: 'fail', steps_completed: 2,
      behavioral_candidates: [behavioralCandidate(sourceFingerprint)], defect_candidates: [c3Candidate()] }
    commitScenario(runDir, result)

    await runCandidateTriage({ runDir, now: () => '2026-09-24T01:00:00.000Z' })
    const candidateFinding = JSON.parse(readFileSync(join(runDir, 'behavioral_findings.jsonl'), 'utf8').trim())
    appendStateVariants(runDir, candidateFinding)

    writeJson(join(runDir, 'scenarios', 'scenario-01', 'result.json'), {
      ...result, behavioral_candidates: [{ ...behavioralCandidate(sourceFingerprint),
        expected_behavior: 'RAW_RESULT_BYPASS_MUST_NOT_APPEAR' }],
    })
    let spawnError = null
    try { await runFinalReport(state, { runDir }) } catch (error) { spawnError = error }
    if (!isSpawnSignal(spawnError)) throw spawnError

    const summary = JSON.parse(readFileSync(join(runDir, 'findings_summary.json'), 'utf8'))
    expect(summary.behavioral_findings).toMatchObject({
      availability: 'available',
      counts: { candidate: 1, confirmed: 1, inconclusive: 1, disproved: 1 },
    })
    expect(summary.behavioral_findings.records).toEqual(expect.arrayContaining([
      expect.objectContaining({ source: 'assertion', oracle: candidateFinding.oracle,
        expected_behavior: candidateFinding.expected_behavior,
        observed_behavior: candidateFinding.observed_behavior,
        reproduction_steps: candidateFinding.reproduction_steps, scope }),
    ]))
    expect(JSON.stringify(summary)).not.toContain('RAW_RESULT_BYPASS_MUST_NOT_APPEAR')

    const manifest = JSON.parse(readFileSync(join(runDir, 'spawn_manifest_final_report.json'), 'utf8'))
    const prompt = manifest.requests[0].dispatch.args.task
    expect(prompt).toContain(join(runDir, 'findings_summary.json'))
    expect(prompt).toContain('behavioral_findings.records')
    expect(prompt).toContain('Do not read `behavioral_findings.jsonl` directly')
    expect(prompt).toMatch(/candidate, confirmed,\s+inconclusive, and disproved/)
    expect(prompt).toContain('expected behavior, observed behavior, reproduction steps, scope')
    expect(prompt).toMatch(/Never read or use any scenario result's raw\s+`behavioral_candidates\[\]`/)

    await runGithubIssuesStage({ runId, runDir, selectionInput: 'none', dryRun: true,
      fileDefects: true, defectsPrecisionMeasured: true, defectSeverityGate: 'low' })
    const triage = JSON.parse(readFileSync(join(runDir, 'product_defects_triage.json'), 'utf8'))
    expect(triage.behavioral_findings).toMatchObject({
      report_only: true, counts: { candidate: 1, confirmed: 1, inconclusive: 1, disproved: 1 },
    })
    expect(triage.behavioral_findings.records).toHaveLength(4)
    const filed = JSON.parse(readFileSync(join(runDir, 'product_defects_filed.json'), 'utf8'))
    expect(filed.filed).toHaveLength(1)
    expect(JSON.stringify(filed)).not.toContain(candidateFinding.expected_behavior)
    expect(existsSync(join(runDir, 'behavioral_findings.jsonl'))).toBe(true)
  })
})
