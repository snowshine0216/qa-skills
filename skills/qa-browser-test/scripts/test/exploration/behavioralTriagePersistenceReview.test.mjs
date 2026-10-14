import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { canonicalResultSha256 } from '../../lib/unit-commit/currentGenerationFence.mjs'
import { runBehavioralTriage } from '../../lib/exploration/behavioralTriage.mjs'
import { runCandidateTriage } from '../../lib/defect-detection/candidateTriageRun.mjs'
import { writeFindingsSummaryArtifact } from '../../lib/run-reporting/findingsSummaryArtifact.mjs'
import {
  candidate, commitAuxiliary, commitScenario, writeJson,
} from './fixtures/behavioralTriageReviewFixtures.mjs'
import {
  confirmationDecision, writeConfirmationEvidence,
} from './fixtures/behavioralConfirmationFixtures.mjs'

const roots = []
const runDir = () => { const root = mkdtempSync(join(tmpdir(), 'btri-persist-')); roots.push(root); return root }
function removeCandidates(result, replacement) {
  const changed = structuredClone(result)
  if (replacement === 'absent') delete changed.behavioral_candidates
  else changed.behavioral_candidates = replacement
  return changed
}
afterEach(() => roots.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true })))

describe('Stage 8 persistence review repairs', () => {
  it('holds prior confirmed behavioral finding after global Stage 8 failure', async () => {
    const root = runDir()
    commitScenario(root, candidate())
    await runBehavioralTriage({ runDir: root })
    const initial = JSON.parse(readFileSync(join(root, 'behavioral_findings.jsonl'), 'utf8'))
    const evidence = writeConfirmationEvidence(root, initial)
    writeJson(join(root, 'control', 'behavioral_dispositions.jsonl'),
      confirmationDecision(initial, evidence))
    await runCandidateTriage({ runDir: root })
    const retained = readFileSync(join(root, 'behavioral_findings.jsonl'), 'utf8')
    rmSync(join(root, evidence.reproductionRef))
    writeFileSync(join(root, 'auxiliary'), 'not-a-directory')

    await runCandidateTriage({ runDir: root })

    const failed = JSON.parse(readFileSync(join(root, 'defect_candidates_triage.json'), 'utf8'))
    const summary = await writeFindingsSummaryArtifact(root)
    expect(failed.behavioral_triage).toMatchObject({ status: 'failed',
      failures: [expect.objectContaining({ code: 'BEHAVIORAL_TRIAGE_FAILED' })] })
    expect(readFileSync(join(root, 'behavioral_findings.jsonl'), 'utf8')).toBe(retained)
    expect(summary.behavioral_findings).toMatchObject({ availability: 'partial', counts: null,
      records: [] })

    rmSync(join(root, 'auxiliary'))
    await runCandidateTriage({ runDir: root })
    const recovered = await writeFindingsSummaryArtifact(root)
    expect(recovered.behavioral_findings).toMatchObject({ availability: 'available',
      counts: expect.objectContaining({ confirmed: 0, inconclusive: 1 }) })
  })

  it('rejects malformed terminal journal before behavioral publication', async () => {
    const root = runDir()
    commitScenario(root, candidate())
    const eventsPath = join(root, 'events.jsonl')
    writeFileSync(eventsPath, `${readFileSync(eventsPath, 'utf8')}{bad-json}\n`)

    await runCandidateTriage({ runDir: root })

    const report = JSON.parse(readFileSync(join(root, 'defect_candidates_triage.json'), 'utf8'))
    expect(report.behavioral_triage).toMatchObject({ status: 'failed', finding_count: 0,
      failures: [expect.objectContaining({ code: 'BEHAVIORAL_TRIAGE_FAILED' })] })
    expect(report.behavioral_triage.failures[0].detail).toContain('Invalid events.jsonl')
  })

  it.each([
    ['scenario', 'absent'], ['scenario', null], ['scenario', false],
    ['auxiliary', 'absent'], ['auxiliary', null], ['auxiliary', false],
  ])('downgrades a confirmed %s source whose candidate container becomes %s', async (kind, replacement) => {
    const root = runDir()
    const scenario = candidate()
    const auxId = `aux-${'c'.repeat(64)}`
    const auxiliary = candidate({ generation: 1, unitKind: 'auxiliary', unitId: auxId,
      evidenceRef: `auxiliary/${auxId}/attempts/1/evidence/after.json` })
    commitScenario(root, scenario)
    commitAuxiliary(root, { original: auxiliary })
    await runBehavioralTriage({ runDir: root })
    const initial = JSON.parse(readFileSync(join(root, 'behavioral_findings.jsonl'), 'utf8'))
    const evidence = writeConfirmationEvidence(root, initial)
    writeJson(join(root, 'control', 'behavioral_dispositions.jsonl'),
      confirmationDecision(initial, evidence))
    await runBehavioralTriage({ runDir: root })
    const resultPath = kind === 'scenario'
      ? join(root, 'scenarios', 'scenario-01', 'result.json')
      : join(root, 'auxiliary', auxId, 'result.json')
    writeJson(resultPath, removeCandidates(JSON.parse(readFileSync(resultPath, 'utf8')), replacement))

    const summary = await runBehavioralTriage({ runDir: root })
    const latest = readFileSync(join(root, 'behavioral_findings.jsonl'), 'utf8')
      .trim().split('\n').map(JSON.parse).at(-1)
    const invalidExecution = kind === 'scenario' ? scenario.execution : auxiliary.execution

    expect(summary).toMatchObject({ findingCount: 1, appendedCount: 1, inconclusiveCount: 1,
      failures: [expect.objectContaining({ code: 'BEHAVIORAL_CANDIDATE_MALFORMED',
        result_path: resultPath })] })
    expect(latest).toMatchObject({ fingerprint: initial.fingerprint, confirmation: 'inconclusive',
      disposition_reason: 'source_authority_invalid', sources: expect.arrayContaining([
        expect.objectContaining({ execution: invalidExecution, source_authority_state: 'invalid' }),
      ]) })
    expect(latest).not.toHaveProperty('confirmation_evidence')
  })

  it.each(['absent', null, false])('keeps a fresh committed result with %s candidates benign', async (replacement) => {
    const root = runDir()
    const result = commitScenario(root, candidate())
    const changed = removeCandidates(result, replacement)
    writeJson(join(root, 'scenarios', 'scenario-01', 'result.json'), changed)
    writeFileSync(join(root, 'events.jsonl'), `${JSON.stringify({
      kind: 'scenario_end', stage: 'execution', scenario_id: 'scenario-01', attempt: 2,
      canonical_result_sha256: canonicalResultSha256(changed),
    })}\n`)

    const summary = await runBehavioralTriage({ runDir: root })

    expect(summary).toMatchObject({ written: false, findingCount: 0, appendedCount: 0,
      inconclusiveCount: 0, rejectedCount: 0, failures: [] })
  })

  it.each([
    ['scenario result.json', 'scenario-result', true],
    ['scenario unit directory', 'scenario-directory', false],
    ['auxiliary result.json', 'auxiliary-result', false],
    ['auxiliary unit directory', 'auxiliary-directory', true],
  ])('downgrades the exact stored source when its %s disappears', async (_label, loss, confirmed) => {
    const root = runDir()
    const scenario = candidate()
    const auxId = `aux-${'a'.repeat(64)}`
    const auxiliary = candidate({ generation: 1, unitKind: 'auxiliary', unitId: auxId,
      evidenceRef: `auxiliary/${auxId}/attempts/1/evidence/after.json` })
    commitScenario(root, scenario)
    commitAuxiliary(root, { original: auxiliary })
    await runBehavioralTriage({ runDir: root })
    const initial = JSON.parse(readFileSync(join(root, 'behavioral_findings.jsonl'), 'utf8'))
    if (confirmed) {
      const evidence = writeConfirmationEvidence(root, initial)
      writeJson(join(root, 'control', 'behavioral_dispositions.jsonl'),
        confirmationDecision(initial, evidence))
      await runBehavioralTriage({ runDir: root })
    }
    const scenarioRoot = join(root, 'scenarios', 'scenario-01')
    const auxiliaryRoot = join(root, 'auxiliary', auxId)
    const target = loss === 'scenario-result' ? join(scenarioRoot, 'result.json')
      : loss === 'scenario-directory' ? scenarioRoot
        : loss === 'auxiliary-result' ? join(auxiliaryRoot, 'result.json') : auxiliaryRoot
    rmSync(target, { recursive: true, force: true })

    const summary = await runBehavioralTriage({ runDir: root })
    const latest = readFileSync(join(root, 'behavioral_findings.jsonl'), 'utf8')
      .trim().split('\n').map(JSON.parse).at(-1)
    const invalidExecution = loss.startsWith('scenario') ? scenario.execution : auxiliary.execution
    const validExecution = loss.startsWith('scenario') ? auxiliary.execution : scenario.execution

    expect(summary).toMatchObject({ findingCount: 1, appendedCount: 1, inconclusiveCount: 1,
      failures: [expect.objectContaining({ code: 'BEHAVIORAL_RESULT_UNREADABLE' })] })
    expect(latest).toMatchObject({ fingerprint: initial.fingerprint, occurrences: 2,
      confirmation: 'inconclusive', disposition_reason: 'source_authority_invalid' })
    expect(latest.sources).toHaveLength(2)
    expect(latest.sources).toEqual(expect.arrayContaining([
      expect.objectContaining({ execution: invalidExecution, source_authority_state: 'invalid' }),
      expect.objectContaining({ execution: validExecution, source_authority_state: 'valid' }),
    ]))
  })

  it('downgrades a confirmed shared fingerprint when its scenario becomes uncommitted', async () => {
    const root = runDir()
    const scenario = candidate()
    const auxId = `aux-${'e'.repeat(64)}`
    const auxiliary = candidate({ generation: 1, unitKind: 'auxiliary', unitId: auxId,
      evidenceRef: `auxiliary/${auxId}/attempts/1/evidence/after.json` })
    commitScenario(root, scenario)
    commitAuxiliary(root, { original: auxiliary })
    await runBehavioralTriage({ runDir: root })
    const initial = JSON.parse(readFileSync(join(root, 'behavioral_findings.jsonl'), 'utf8'))
    const evidence = writeConfirmationEvidence(root, initial)
    writeJson(join(root, 'control', 'behavioral_dispositions.jsonl'),
      confirmationDecision(initial, evidence))
    await runBehavioralTriage({ runDir: root })
    writeJson(join(root, 'scenarios', 'scenario-01', 'meta.json'), {
      scenario_id: 'scenario-01', attempt: 99,
    })

    const summary = await runBehavioralTriage({ runDir: root })
    const latest = readFileSync(join(root, 'behavioral_findings.jsonl'), 'utf8')
      .trim().split('\n').map(JSON.parse).at(-1)

    expect(summary).toMatchObject({ findingCount: 1, appendedCount: 1, inconclusiveCount: 1,
      failures: [expect.objectContaining({ code: 'BEHAVIORAL_SOURCE_UNCOMMITTED' })] })
    expect(latest).toMatchObject({ fingerprint: initial.fingerprint, confirmation: 'inconclusive',
      disposition_reason: 'source_authority_invalid', sources: expect.arrayContaining([
        expect.objectContaining({ execution: scenario.execution, source_authority_state: 'invalid' }),
        expect.objectContaining({ execution: auxiliary.execution, source_authority_state: 'valid' }),
      ]) })
  })

  it('downgrades a confirmed shared fingerprint when its auxiliary manifest is unreadable', async () => {
    const root = runDir()
    const scenario = candidate()
    const auxId = `aux-${'f'.repeat(64)}`
    const auxiliary = candidate({ generation: 1, unitKind: 'auxiliary', unitId: auxId,
      evidenceRef: `auxiliary/${auxId}/attempts/1/evidence/after.json` })
    commitScenario(root, scenario)
    commitAuxiliary(root, { original: auxiliary })
    await runBehavioralTriage({ runDir: root })
    const initial = JSON.parse(readFileSync(join(root, 'behavioral_findings.jsonl'), 'utf8'))
    const evidence = writeConfirmationEvidence(root, initial)
    writeJson(join(root, 'control', 'behavioral_dispositions.jsonl'),
      confirmationDecision(initial, evidence))
    await runBehavioralTriage({ runDir: root })
    writeFileSync(join(root, 'auxiliary', auxId, 'manifest.json'), '{broken')

    const summary = await runBehavioralTriage({ runDir: root })
    const latest = readFileSync(join(root, 'behavioral_findings.jsonl'), 'utf8')
      .trim().split('\n').map(JSON.parse).at(-1)

    expect(summary).toMatchObject({ findingCount: 1, appendedCount: 1, inconclusiveCount: 1,
      failures: [expect.objectContaining({ code: 'BEHAVIORAL_RESULT_UNREADABLE' })] })
    expect(latest).toMatchObject({ fingerprint: initial.fingerprint, confirmation: 'inconclusive',
      disposition_reason: 'source_authority_invalid', sources: expect.arrayContaining([
        expect.objectContaining({ execution: scenario.execution, source_authority_state: 'valid' }),
        expect.objectContaining({ execution: auxiliary.execution, source_authority_state: 'invalid' }),
      ]) })
  })

  it('rejects parent confirmation without same-scope clean-baseline reproduction', async () => {
    const root = runDir()
    commitScenario(root, candidate())
    await runBehavioralTriage({ runDir: root, now: () => '2026-09-24T01:00:00.000Z' })
    const finding = JSON.parse(readFileSync(join(root, 'behavioral_findings.jsonl'), 'utf8'))
    const unrelatedRef = 'control/behavioral-evidence/unrelated.json'
    writeJson(join(root, unrelatedRef), { exists: true })
    const valid = writeConfirmationEvidence(root, finding)
    const wrongBuild = writeConfirmationEvidence(root, finding, { prefix: 'wrong-build',
      identityOverrides: { scope: { ...finding.scope, environment_build: 'build-elsewhere' } } })
    const wrongAccount = writeConfirmationEvidence(root, finding, { prefix: 'wrong-account',
      identityOverrides: { scope: { ...finding.scope, account: 'account-elsewhere' } } })
    const wrongRun = writeConfirmationEvidence(root, finding, { prefix: 'wrong-run',
      identityOverrides: { run_id: 'run-elsewhere' } })
    const wrongFinding = writeConfirmationEvidence(root, finding, { prefix: 'wrong-finding',
      identityOverrides: { finding_fingerprint: 'f'.repeat(64) } })
    const wrongOracle = writeConfirmationEvidence(root, finding, { prefix: 'wrong-oracle',
      identityOverrides: { oracle_source_ref: 'spec.md#unrelated' } })
    const common = confirmationDecision(finding, valid)
    writeFileSync(join(root, 'control', 'behavioral_dispositions.jsonl'), [
      { ...common, source_ref: 'repro.md#arbitrary', evidence_refs: [unrelatedRef] },
      confirmationDecision(finding, wrongBuild), confirmationDecision(finding, wrongAccount),
      confirmationDecision(finding, wrongRun), confirmationDecision(finding, wrongFinding),
      confirmationDecision(finding, wrongOracle),
      { ...common, source_ref: 'control/behavioral-evidence/missing-receipt.json' },
      common,
    ].map(JSON.stringify).join('\n') + '\n')

    const summary = await runBehavioralTriage({ runDir: root,
      now: () => '2026-09-24T02:00:00.000Z' })
    const records = readFileSync(join(root, 'behavioral_findings.jsonl'), 'utf8')
      .trim().split('\n').map(JSON.parse)

    expect(summary).toMatchObject({ findingCount: 1, appendedCount: 1, rejectedCount: 7 })
    expect(records.at(-1)).toMatchObject({ confirmation: 'confirmed',
      confirmation_evidence: { source_ref: valid.receiptRef } })
  })

  it('persists a valid parent-authored clean-baseline confirmation on reconciliation', async () => {
    const root = runDir()
    commitScenario(root, candidate())
    await runBehavioralTriage({ runDir: root, now: () => '2026-09-24T01:00:00.000Z' })
    const initial = JSON.parse(readFileSync(join(root, 'behavioral_findings.jsonl'), 'utf8'))
    const evidence = writeConfirmationEvidence(root, initial)
    writeJson(join(root, 'control', 'behavioral_dispositions.jsonl'),
      confirmationDecision(initial, evidence))

    const summary = await runBehavioralTriage({ runDir: root, now: () => '2026-09-24T02:00:00.000Z' })
    const records = readFileSync(join(root, 'behavioral_findings.jsonl'), 'utf8').trim().split('\n').map(JSON.parse)

    expect(summary).toMatchObject({ findingCount: 1, appendedCount: 1, rejectedCount: 0 })
    expect(records.at(-1)).toMatchObject({ confirmation: 'confirmed',
      confirmation_evidence: { authored_by: 'parent', reproduced: true } })

    rmSync(join(root, evidence.reproductionRef))
    const downgraded = await runBehavioralTriage({ runDir: root,
      now: () => '2026-09-24T03:00:00.000Z' })
    const afterRemoval = readFileSync(join(root, 'behavioral_findings.jsonl'), 'utf8')
      .trim().split('\n').map(JSON.parse)
    expect(downgraded).toMatchObject({ appendedCount: 1, rejectedCount: 1,
      inconclusiveCount: 1 })
    expect(afterRemoval.at(-1)).toMatchObject({ confirmation: 'inconclusive',
      disposition_reason: 'disposition_evidence_unavailable' })
  })

  it('persists a valid parent-authored disproof on reconciliation', async () => {
    const root = runDir()
    commitScenario(root, candidate())
    await runBehavioralTriage({ runDir: root })
    const initial = JSON.parse(readFileSync(join(root, 'behavioral_findings.jsonl'), 'utf8'))
    const evidenceRef = 'control/behavioral-evidence/healthy-control.json'
    writeJson(join(root, evidenceRef), { reproduced: false })
    writeJson(join(root, 'control', 'behavioral_dispositions.jsonl'), {
      schema_version: 'qbt-behavioral-disposition/v1', fingerprint: initial.fingerprint,
      state: 'disproved', authored_by: 'parent', reason: 'healthy control matched the oracle',
      source_ref: 'repro.md#healthy-control', evidence_refs: [evidenceRef],
    })

    await runBehavioralTriage({ runDir: root })
    const records = readFileSync(join(root, 'behavioral_findings.jsonl'), 'utf8').trim().split('\n').map(JSON.parse)
    expect(records.at(-1)).toMatchObject({ confirmation: 'disproved',
      disposition_reason: 'healthy control matched the oracle',
      disposition_evidence: { authored_by: 'parent' } })

    rmSync(join(root, 'control', 'behavioral_dispositions.jsonl'))
    const executorReplay = await runBehavioralTriage({ runDir: root })
    const afterReplay = readFileSync(join(root, 'behavioral_findings.jsonl'), 'utf8')
      .trim().split('\n').map(JSON.parse)
    expect(executorReplay).toMatchObject({ appendedCount: 1, rejectedCount: 1 })
    expect(afterReplay.at(-1)).toMatchObject({ confirmation: 'candidate' })
  })

  it('applies parent dispositions in JSONL order when an older decision evidence expired', async () => {
    const root = runDir()
    commitScenario(root, candidate())
    await runBehavioralTriage({ runDir: root })
    const initial = JSON.parse(readFileSync(join(root, 'behavioral_findings.jsonl'), 'utf8'))
    const evidence = writeConfirmationEvidence(root, initial, { prefix: 'current' })
    const common = confirmationDecision(initial, evidence)
    writeFileSync(join(root, 'control', 'behavioral_dispositions.jsonl'), [
      { ...common, source_ref: 'control/behavioral-evidence/expired.json',
        evidence_refs: ['control/behavioral-evidence/expired.json'] }, common,
    ].map(JSON.stringify).join('\n') + '\n')

    const summary = await runBehavioralTriage({ runDir: root })
    const records = readFileSync(join(root, 'behavioral_findings.jsonl'), 'utf8')
      .trim().split('\n').map(JSON.parse)
    expect(summary).toMatchObject({ appendedCount: 1, rejectedCount: 1,
      inconclusiveCount: 0 })
    expect(records.at(-1)).toMatchObject({ confirmation: 'confirmed',
      confirmation_evidence: { evidence_refs: evidence.evidenceRefs } })
  })

  it('rejects a shape-less existing store record instead of counting it as a finding', async () => {
    const root = runDir()
    writeJson(join(root, 'run.json'), { run_id: 'run-1' })
    writeFileSync(join(root, 'behavioral_findings.jsonl'), '{}\n')

    const summary = await runBehavioralTriage({ runDir: root })

    expect(summary).toMatchObject({ written: false, findingCount: 0, rejectedCount: 1 })
    expect(summary.failures[0]).toMatchObject({ code: 'BEHAVIORAL_STORE_RECORD_INVALID' })
  })

  it('records behavioral rejections in the Stage 8 triage artifact while C3 still runs', async () => {
    const root = runDir()
    const malformed = candidate({ oracle: null })
    const result = commitScenario(root, malformed)
    result.defect_candidates = [{ channel: 'network', level: 'error', url: 'https://env/app.js',
      status: 404, message: 'missing', ts: 1 }]
    writeJson(join(root, 'scenarios', 'scenario-01', 'result.json'), result)
    const eventsPath = join(root, 'events.jsonl')
    const event = JSON.parse(readFileSync(eventsPath, 'utf8'))
    writeFileSync(eventsPath, `${JSON.stringify({ ...event,
      canonical_result_sha256: canonicalResultSha256(result) })}\n`)

    const summary = await runCandidateTriage({ runDir: root })
    const report = JSON.parse(readFileSync(join(root, 'defect_candidates_triage.json'), 'utf8'))

    expect(summary).toMatchObject({ defectCount: 1, behavioralRejectedCount: 1 })
    expect(report.behavioral_triage).toMatchObject({ status: 'succeeded', rejected_count: 1,
      failures: [expect.objectContaining({ code: 'BEHAVIORAL_CANDIDATE_MALFORMED' })] })
  })
})
