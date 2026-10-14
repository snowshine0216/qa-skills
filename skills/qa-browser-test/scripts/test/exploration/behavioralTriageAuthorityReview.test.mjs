import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { runBehavioralTriage } from '../../lib/exploration/behavioralTriage.mjs'
import {
  baseScope, candidate, commitAuxiliary, commitScenario, scenarioManifest,
  sourceFingerprintFor, writeJson,
} from './fixtures/behavioralTriageReviewFixtures.mjs'
import {
  confirmationDecision, writeConfirmationEvidence,
} from './fixtures/behavioralConfirmationFixtures.mjs'

const roots = []
const runDir = () => { const root = mkdtempSync(join(tmpdir(), 'btri-review-')); roots.push(root); return root }
function rewriteCommitted(root, mutate) {
  const pointerPath = join(root, 'context', 'execution_policy_commit.json')
  const pointer = JSON.parse(readFileSync(pointerPath, 'utf8'))
  const policy = JSON.parse(readFileSync(pointer.policy_path, 'utf8'))
  const bindings = JSON.parse(readFileSync(pointer.bindings_path, 'utf8'))
  const changed = mutate({ policy, bindings })
  writeJson(pointer.policy_path, changed.policy)
  writeJson(pointer.bindings_path, changed.bindings)
  writeJson(pointerPath, { ...pointer,
    policy_digest: sha256Bytes(canonicalLeanJson(changed.policy)),
    bindings_digest: sha256Bytes(canonicalLeanJson(changed.bindings)) })
}
afterEach(() => roots.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true })))

describe('Stage 8 authority review repairs', () => {
  it.each([1, 2, 3])('keeps digest-bound v%s frozen scope confirmable', async (manifestVersion) => {
    const root = runDir()
    const input = candidate({ fingerprint: sourceFingerprintFor(undefined, manifestVersion) })
    commitScenario(root, input, { manifestVersion })

    await runBehavioralTriage({ runDir: root })

    const finding = JSON.parse(readFileSync(join(root, 'behavioral_findings.jsonl'), 'utf8'))
    expect(finding).toMatchObject({ confirmation: 'candidate', scope: baseScope,
      sources: [expect.objectContaining({ source_authority_state: 'valid' })] })
  })

  it('downgrades a confirmed auxiliary source when the active run identity changes', async () => {
    const root = runDir()
    const auxId = `aux-${'1'.repeat(64)}`
    const auxiliary = candidate({ generation: 1, unitKind: 'auxiliary', unitId: auxId,
      evidenceRef: `auxiliary/${auxId}/attempts/1/evidence/after.json` })
    writeJson(join(root, 'run.json'), { run_id: 'run-1' })
    commitAuxiliary(root, { original: auxiliary })
    await runBehavioralTriage({ runDir: root })
    const initial = JSON.parse(readFileSync(join(root, 'behavioral_findings.jsonl'), 'utf8'))
    expect(initial).toMatchObject({ confirmation: 'candidate', sources: [expect.objectContaining({
      execution: auxiliary.execution, source_authority_state: 'valid',
    })] })
    const evidence = writeConfirmationEvidence(root, initial)
    writeJson(join(root, 'control', 'behavioral_dispositions.jsonl'),
      confirmationDecision(initial, evidence))
    await runBehavioralTriage({ runDir: root })
    const confirmed = readFileSync(join(root, 'behavioral_findings.jsonl'), 'utf8')
      .trim().split('\n').map(JSON.parse).at(-1)
    expect(confirmed).toMatchObject({ fingerprint: initial.fingerprint, confirmation: 'confirmed' })

    writeJson(join(root, 'run.json'), { run_id: 'foreign-run' })
    const summary = await runBehavioralTriage({ runDir: root })
    const latest = readFileSync(join(root, 'behavioral_findings.jsonl'), 'utf8')
      .trim().split('\n').map(JSON.parse).at(-1)

    expect(summary).toMatchObject({ findingCount: 1, appendedCount: 1, inconclusiveCount: 1,
      failures: [expect.objectContaining({ code: 'BEHAVIORAL_SOURCE_AUTHORITY_INVALID' })] })
    expect(latest).toMatchObject({ fingerprint: initial.fingerprint, confirmation: 'inconclusive',
      disposition_reason: 'source_authority_invalid', sources: [expect.objectContaining({
        execution: auxiliary.execution, source_authority_state: 'invalid',
      })] })
    expect(latest).not.toHaveProperty('confirmation_evidence')
  })

  it.each([
    ['manifest and candidate', { manifestRunId: 'foreign-run', resultRunId: 'foreign-run',
      candidateRunId: 'foreign-run' }],
    ['result', { manifestRunId: 'run-1', resultRunId: 'foreign-run', candidateRunId: 'run-1' }],
  ])('rejects an auxiliary source with a foreign %s run identity', async (_label, identity) => {
    const root = runDir()
    const auxId = `aux-${'2'.repeat(64)}`
    const auxiliary = candidate({ generation: 1, unitKind: 'auxiliary', unitId: auxId,
      evidenceRef: `auxiliary/${auxId}/attempts/1/evidence/after.json`, execution: {
        run_id: identity.candidateRunId, unit_kind: 'auxiliary', unit_id: auxId,
        generation: 1, source_fingerprint: sourceFingerprintFor(undefined),
      } })
    writeJson(join(root, 'run.json'), { run_id: 'run-1' })
    commitAuxiliary(root, { original: auxiliary, manifestRunId: identity.manifestRunId,
      resultRunId: identity.resultRunId })

    const summary = await runBehavioralTriage({ runDir: root })

    expect(summary).toMatchObject({ written: false, findingCount: 0,
      failures: [expect.objectContaining({ code: 'BEHAVIORAL_SOURCE_AUTHORITY_INVALID' })] })
  })

  it.each([
    ['unsupported policy and bindings schemas', ({ policy, bindings }) => ({
      policy: { ...policy, schema_version: 'qbt-execution-policy/v99' },
      bindings: { ...bindings, schema_version: 'qbt-prerequisite-bindings/v99' },
    })],
    ['a plan digest outside the frozen manifest', ({ policy, bindings }) => ({
      policy: { ...policy, plan_digest: 'other-plan' },
      bindings: { ...bindings, plan_digest: 'other-plan' },
    })],
    ['a foreign policy run ID', ({ policy, bindings }) => ({
      policy: { ...policy, run_id: 'run-elsewhere' }, bindings,
    })],
  ])('rejects recomputed committed authority with %s', async (_label, mutate) => {
    const root = runDir()
    commitScenario(root, candidate())
    rewriteCommitted(root, mutate)

    const summary = await runBehavioralTriage({ runDir: root })

    expect(summary).toMatchObject({ written: false, findingCount: 0,
      failures: [expect.objectContaining({ code: 'BEHAVIORAL_SOURCE_AUTHORITY_INVALID' })] })
  })

  it('downgrades stored candidate when committed authority becomes corrupt', async () => {
    const root = runDir()
    const scenario = candidate()
    commitScenario(root, scenario)
    const auxId = `aux-${'b'.repeat(64)}`
    const evidenceRef = `auxiliary/${auxId}/attempts/1/evidence/after.json`
    commitAuxiliary(root, { original: candidate({ generation: 1, unitKind: 'auxiliary',
      unitId: auxId, evidenceRef, source: 'assertion' }) })
    await runBehavioralTriage({ runDir: root, now: () => '2026-09-24T01:00:00.000Z' })
    const initial = JSON.parse(readFileSync(join(root, 'behavioral_findings.jsonl'), 'utf8'))
    const evidence = writeConfirmationEvidence(root, initial)
    writeJson(join(root, 'control', 'behavioral_dispositions.jsonl'),
      confirmationDecision(initial, evidence))
    await runBehavioralTriage({ runDir: root, now: () => '2026-09-24T01:30:00.000Z' })
    const pointerPath = join(root, 'context', 'execution_policy_commit.json')
    const validPointer = JSON.parse(readFileSync(pointerPath, 'utf8'))

    writeJson(pointerPath, {
      schema_version: 'qbt-execution-policy-commit/v1', status: 'committed',
      policy_digest: '0'.repeat(64), bindings_digest: '0'.repeat(64),
      policy_path: join(root, 'context', 'policy.json'),
      bindings_path: join(root, 'context', 'bindings.json'),
    })
    const summary = await runBehavioralTriage({ runDir: root,
      now: () => '2026-09-24T02:00:00.000Z' })
    const records = readFileSync(join(root, 'behavioral_findings.jsonl'), 'utf8')
      .trim().split('\n').map(JSON.parse)

    expect(summary).toMatchObject({ appendedCount: 1, inconclusiveCount: 1,
      failures: [expect.objectContaining({ code: 'BEHAVIORAL_SOURCE_AUTHORITY_INVALID' })] })
    expect(records.at(-1)).toMatchObject({ confirmation: 'inconclusive',
      disposition_reason: 'source_authority_invalid',
      sources: expect.arrayContaining([
        expect.objectContaining({ execution: scenario.execution, source_authority_state: 'invalid' }),
        expect.objectContaining({ execution: expect.objectContaining({ unit_kind: 'auxiliary' }),
          source_authority_state: 'valid' }),
      ]) })

    writeJson(pointerPath, validPointer)
    const recovered = await runBehavioralTriage({ runDir: root,
      now: () => '2026-09-24T03:00:00.000Z' })
    const afterRecovery = readFileSync(join(root, 'behavioral_findings.jsonl'), 'utf8')
      .trim().split('\n').map(JSON.parse)
    expect(recovered).toMatchObject({ appendedCount: 1, inconclusiveCount: 0 })
    expect(afterRecovery.at(-1)).toMatchObject({ confirmation: 'confirmed',
      confirmation_evidence: { source_ref: evidence.receiptRef } })
  })

  it('downgrades the exact confirmed source when a present policy pointer has malformed status', async () => {
    const root = runDir()
    const scenario = candidate()
    commitScenario(root, scenario)
    const auxId = `aux-${'d'.repeat(64)}`
    const evidenceRef = `auxiliary/${auxId}/attempts/1/evidence/after.json`
    commitAuxiliary(root, { original: candidate({ generation: 1, unitKind: 'auxiliary',
      unitId: auxId, evidenceRef, source: 'assertion' }) })
    await runBehavioralTriage({ runDir: root, now: () => '2026-09-24T01:00:00.000Z' })
    const initial = JSON.parse(readFileSync(join(root, 'behavioral_findings.jsonl'), 'utf8'))
    const evidence = writeConfirmationEvidence(root, initial)
    writeJson(join(root, 'control', 'behavioral_dispositions.jsonl'),
      confirmationDecision(initial, evidence))
    await runBehavioralTriage({ runDir: root, now: () => '2026-09-24T01:30:00.000Z' })
    const pointerPath = join(root, 'context', 'execution_policy_commit.json')
    const pointer = JSON.parse(readFileSync(pointerPath, 'utf8'))
    writeJson(pointerPath, { ...pointer, status: 'garbled' })

    const summary = await runBehavioralTriage({ runDir: root,
      now: () => '2026-09-24T02:00:00.000Z' })
    const records = readFileSync(join(root, 'behavioral_findings.jsonl'), 'utf8')
      .trim().split('\n').map(JSON.parse)
    const latest = records.at(-1)

    expect(summary).toMatchObject({ findingCount: 1, appendedCount: 1, inconclusiveCount: 1,
      failures: [expect.objectContaining({ code: 'BEHAVIORAL_SOURCE_AUTHORITY_INVALID' })] })
    expect(latest).toMatchObject({ fingerprint: initial.fingerprint, confirmation: 'inconclusive',
      disposition_reason: 'source_authority_invalid',
      sources: expect.arrayContaining([
        expect.objectContaining({ execution: scenario.execution, source_authority_state: 'invalid' }),
        expect.objectContaining({ execution: expect.objectContaining({ unit_kind: 'auxiliary' }),
          source_authority_state: 'valid' }),
      ]) })
    expect(latest).not.toHaveProperty('confirmation_evidence')
  })

  it('downgrades every behavioral fingerprint from one execution when its pointer is malformed', async () => {
    const root = runDir()
    const first = candidate()
    const second = candidate({ observed_behavior: 'Save duplicates the selected value' })
    commitScenario(root, [first, second])
    await runBehavioralTriage({ runDir: root, now: () => '2026-09-24T01:00:00.000Z' })
    const initial = readFileSync(join(root, 'behavioral_findings.jsonl'), 'utf8')
      .trim().split('\n').map(JSON.parse)
    const confirmedFinding = initial[0]
    const evidence = writeConfirmationEvidence(root, confirmedFinding)
    writeJson(join(root, 'control', 'behavioral_dispositions.jsonl'),
      confirmationDecision(confirmedFinding, evidence))
    await runBehavioralTriage({ runDir: root, now: () => '2026-09-24T01:30:00.000Z' })
    const pointerPath = join(root, 'context', 'execution_policy_commit.json')
    const pointer = JSON.parse(readFileSync(pointerPath, 'utf8'))
    writeJson(pointerPath, { ...pointer, status: 'garbled' })

    const summary = await runBehavioralTriage({ runDir: root,
      now: () => '2026-09-24T02:00:00.000Z' })
    const records = readFileSync(join(root, 'behavioral_findings.jsonl'), 'utf8')
      .trim().split('\n').map(JSON.parse)
    const latest = new Map(records.map((finding) => [finding.fingerprint, finding]))

    expect(summary).toMatchObject({ findingCount: 2, appendedCount: 2, inconclusiveCount: 2,
      failures: [expect.objectContaining({ code: 'BEHAVIORAL_SOURCE_AUTHORITY_INVALID' })] })
    expect([...latest.keys()].sort()).toEqual(initial.map((finding) => finding.fingerprint).sort())
    expect([...latest.values()]).toEqual(expect.arrayContaining(initial.map((finding) =>
      expect.objectContaining({ fingerprint: finding.fingerprint, confirmation: 'inconclusive',
        disposition_reason: 'source_authority_invalid', sources: [expect.objectContaining({
          execution: first.execution, source_authority_state: 'invalid',
        })] }))))
    expect([...latest.values()].some((finding) => finding.confirmation === 'confirmed')).toBe(false)
  })

  it('rejects digest-consistent bindings that forge frozen manifest prerequisites', async () => {
    const root = runDir()
    const forgedScope = { ...baseScope, environment_build: 'forged-build',
      prerequisite_ids: ['forged-prerequisite'] }
    commitScenario(root, candidate({ scope: forgedScope }))
    const pointerPath = join(root, 'context', 'execution_policy_commit.json')
    const pointer = JSON.parse(readFileSync(pointerPath, 'utf8'))
    const bindings = JSON.parse(readFileSync(pointer.bindings_path, 'utf8'))
    const forgedBindings = { ...bindings, bindings: [{ unit_id: 'scenario-01', requires: [{
      prerequisite_id: 'forged-prerequisite', scope: { environment_build: 'forged-build' },
    }] }] }
    writeJson(pointer.bindings_path, forgedBindings)
    writeJson(pointerPath, { ...pointer,
      bindings_digest: sha256Bytes(canonicalLeanJson(forgedBindings)) })

    const summary = await runBehavioralTriage({ runDir: root })

    expect(summary).toMatchObject({ written: false, findingCount: 0,
      failures: [expect.objectContaining({ code: 'BEHAVIORAL_SOURCE_AUTHORITY_INVALID' })] })
  })

  it('rejects a digest-consistent frozen manifest with duplicate exact scenario units', async () => {
    const root = runDir()
    const original = scenarioManifest().units[0]
    const manifest = scenarioManifest({ units: [original, structuredClone(original)] })
    const input = candidate({ fingerprint: sha256Bytes(canonicalLeanJson(manifest)) })
    commitScenario(root, input, { manifest })

    const summary = await runBehavioralTriage({ runDir: root })

    expect(summary).toMatchObject({ written: false, findingCount: 0,
      failures: [expect.objectContaining({ code: 'BEHAVIORAL_SOURCE_AUTHORITY_INVALID' })] })
  })

  it('rejects malformed prerequisites but accepts a v3 unit with omitted empty requires', async () => {
    const malformed = runDir()
    const malformedRequires = [{ scope: { environment_build: 'build-17' } }]
    const malformedManifest = scenarioManifest({ requires: malformedRequires })
    commitScenario(malformed, candidate({ fingerprint:
      sha256Bytes(canonicalLeanJson(malformedManifest)) }), {
      manifest: malformedManifest, requires: malformedRequires,
    })

    const rejected = await runBehavioralTriage({ runDir: malformed })

    expect(rejected).toMatchObject({ written: false, findingCount: 0,
      failures: [expect.objectContaining({ code: 'BEHAVIORAL_SOURCE_AUTHORITY_INVALID' })] })

    const empty = runDir()
    const emptyManifest = scenarioManifest({ includeRequires: false })
    const emptyScope = { environment_build: 'opaque:run-1', account: 'account-new',
      prerequisite_ids: [] }
    commitScenario(empty, candidate({ scope: emptyScope,
      fingerprint: sha256Bytes(canonicalLeanJson(emptyManifest)) }), {
      stage: 'execution_v3', manifest: emptyManifest, requires: [],
    })

    const accepted = await runBehavioralTriage({ runDir: empty })
    const finding = JSON.parse(readFileSync(join(empty, 'behavioral_findings.jsonl'), 'utf8'))
    expect(accepted).toMatchObject({ findingCount: 1, inconclusiveCount: 0, failures: [] })
    expect(finding).toMatchObject({ confirmation: 'candidate', scope: emptyScope })
  })

  it('uses the frozen manifest digest when its plan digest fields are absent', async () => {
    const valid = runDir()
    const manifest = scenarioManifest({ includePlanDigest: false })
    const input = candidate({ fingerprint: sha256Bytes(canonicalLeanJson(manifest)) })
    commitScenario(valid, input, { manifest })

    const accepted = await runBehavioralTriage({ runDir: valid })
    expect(accepted).toMatchObject({ findingCount: 1, inconclusiveCount: 0, failures: [] })

    const unrelated = runDir()
    commitScenario(unrelated, input, { manifest, planDigest: 'unrelated-plan' })
    const rejected = await runBehavioralTriage({ runDir: unrelated })
    expect(rejected).toMatchObject({ written: false, findingCount: 0,
      failures: [expect.objectContaining({ code: 'BEHAVIORAL_SOURCE_AUTHORITY_INVALID' })] })
  })

  it('separates absent legacy authority from corrupt committed manifest and dispatch authority', async () => {
    const legacy = runDir()
    commitScenario(legacy, candidate())
    rmSync(join(legacy, 'context', 'execution_policy_commit.json'))
    rmSync(join(legacy, 'coverage_execution_manifest.json'))
    const absent = await runBehavioralTriage({ runDir: legacy })
    const legacyFinding = JSON.parse(readFileSync(join(legacy, 'behavioral_findings.jsonl'), 'utf8'))
    expect(absent.failures).toEqual([])
    expect(legacyFinding).toMatchObject({ confirmation: 'inconclusive',
      disposition_reason: 'scope_authority_missing' })

    const corruptManifest = runDir()
    commitScenario(corruptManifest, candidate())
    writeFileSync(join(corruptManifest, 'coverage_execution_manifest.json'), '{broken')
    const manifestResult = await runBehavioralTriage({ runDir: corruptManifest })
    expect(manifestResult).toMatchObject({ findingCount: 0, failures: [
      expect.objectContaining({ code: 'BEHAVIORAL_SOURCE_AUTHORITY_INVALID' }),
    ] })

    const corruptDispatch = runDir()
    commitScenario(corruptDispatch, candidate())
    writeJson(join(corruptDispatch, 'dispatch', 'stage_pool_requests.json'), {})
    const dispatchResult = await runBehavioralTriage({ runDir: corruptDispatch })
    expect(dispatchResult).toMatchObject({ findingCount: 0, failures: [
      expect.objectContaining({ code: 'BEHAVIORAL_SOURCE_AUTHORITY_INVALID' }),
    ] })
  })

  it('makes a new shared fingerprint inconclusive when any exact source authority is invalid', async () => {
    const root = runDir()
    commitScenario(root, candidate())
    const auxId = `aux-${'c'.repeat(64)}`
    const evidenceRef = `auxiliary/${auxId}/attempts/1/evidence/after.json`
    commitAuxiliary(root, { original: candidate({ generation: 1, unitKind: 'auxiliary',
      unitId: auxId, evidenceRef }) })
    const pointerPath = join(root, 'context', 'execution_policy_commit.json')
    const pointer = JSON.parse(readFileSync(pointerPath, 'utf8'))
    writeJson(pointerPath, { ...pointer, policy_digest: '0'.repeat(64) })

    const summary = await runBehavioralTriage({ runDir: root })
    const findings = readFileSync(join(root, 'behavioral_findings.jsonl'), 'utf8')
      .trim().split('\n').map(JSON.parse)

    expect(summary).toMatchObject({ findingCount: 1, inconclusiveCount: 1 })
    expect(findings).toHaveLength(1)
    expect(findings[0]).toMatchObject({ disposition_reason: 'source_authority_invalid' })
    expect(findings[0].sources).toHaveLength(2)
  })

  it('selects the exact generation account instead of another generation for the same unit', async () => {
    const root = runDir()
    const input = candidate()
    commitScenario(root, input, { dispatches: [
      { stage: 'execution', unit_kind: 'scenario', unit_id: 'scenario-01', generation: 1,
        account_username: 'account-old' },
      { stage: 'execution', unit_kind: 'scenario', unit_id: 'scenario-01', generation: 2,
        account_username: 'account-new' },
    ] })

    await runBehavioralTriage({ runDir: root })

    const finding = JSON.parse(readFileSync(join(root, 'behavioral_findings.jsonl'), 'utf8'))
    expect(finding).toMatchObject({ confirmation: 'candidate', scope: baseScope })
  })

  it('rejects an auxiliary result changed after its terminal receipt', async () => {
    const root = runDir()
    writeJson(join(root, 'run.json'), { run_id: 'run-1' })
    const auxId = `aux-${'b'.repeat(64)}`
    const evidenceRef = `auxiliary/${auxId}/attempts/1/evidence/after.json`
    const original = candidate({ generation: 1, unitKind: 'auxiliary', unitId: auxId, evidenceRef })
    const current = candidate({ generation: 1, unitKind: 'auxiliary', unitId: auxId, evidenceRef,
      observed_behavior: 'A changed canonical observation' })
    commitAuxiliary(root, { original, current })

    const summary = await runBehavioralTriage({ runDir: root })

    expect(summary).toMatchObject({ written: false, findingCount: 0, rejectedCount: 1 })
    expect(summary.failures[0]).toMatchObject({ code: 'BEHAVIORAL_SOURCE_UNCOMMITTED' })
  })

  it('uses an honest run-scoped opaque build for v3 units with zero prerequisites', async () => {
    const root = runDir()
    const input = candidate({ scope: { ...baseScope, prerequisite_ids: [] },
      fingerprint: sourceFingerprintFor([]) })
    commitScenario(root, input, { stage: 'execution_v3', requires: [] })

    await runBehavioralTriage({ runDir: root })

    const finding = JSON.parse(readFileSync(join(root, 'behavioral_findings.jsonl'), 'utf8'))
    expect(finding).toMatchObject({ confirmation: 'inconclusive',
      disposition_reason: 'scope_authority_mismatch', scope_provenance: 'run_scoped_opaque',
      scope: { environment_build: 'opaque:run-1', account: 'account-new', prerequisite_ids: [] } })
  })
})
