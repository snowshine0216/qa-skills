import { afterEach, describe, expect, it } from 'vitest'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { canonicalLeanJson } from '../../../../../lib/canonical-json.mjs'
import { runBehavioralTriage } from '../../lib/exploration/behavioralTriage.mjs'
import {
  candidate, commitAuxiliary, commitFrozenScenarioAttempt, commitScenario, writeJson,
} from './fixtures/behavioralTriageReviewFixtures.mjs'
import {
  confirmationDecision, writeConfirmationEvidence,
} from './fixtures/behavioralConfirmationFixtures.mjs'

const roots = []
const runDir = () => { const root = mkdtempSync(join(tmpdir(), 'btri-attempts-')); roots.push(root); return root }
const records = (root) => readFileSync(join(root, 'behavioral_findings.jsonl'), 'utf8')
  .trim().split('\n').map(JSON.parse)
afterEach(() => roots.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true })))

describe('Stage 8 committed scenario attempts', () => {
  it('finds earlier committed behavioral attempt after later pass', async () => {
    const root = runDir()
    await commitFrozenScenarioAttempt(root, {
      generation: 1, behavioralCandidates: [candidate({ generation: 1 })],
    })
    await commitFrozenScenarioAttempt(root, { generation: 2, status: 'pass' })

    const summary = await runBehavioralTriage({ runDir: root })
    const finding = records(root).at(-1)

    expect(summary).toMatchObject({ findingCount: 1, rejectedCount: 0 })
    expect(finding.sources).toEqual([expect.objectContaining({
      execution: expect.objectContaining({ generation: 1 }),
      result_path: join(root, 'scenarios', 'scenario-01', 'attempts', '1',
        'committed_result.json'),
    })])
  })

  it('downgrades only matching generation when prior frozen result is lost', async () => {
    const root = runDir()
    await commitFrozenScenarioAttempt(root, {
      generation: 1, behavioralCandidates: [candidate({ generation: 1 })],
    })
    await commitFrozenScenarioAttempt(root, {
      generation: 2, behavioralCandidates: [candidate({ generation: 2 })],
    })
    await runBehavioralTriage({ runDir: root })
    const prior = records(root).at(-1)
    const canonicalPath = join(root, 'scenarios', 'scenario-01', 'result.json')
    writeFileSync(join(root, 'behavioral_findings.jsonl'), `${JSON.stringify({ ...prior,
      sources: prior.sources.map((source) => ({ ...source, result_path: canonicalPath })),
    })}\n`)
    rmSync(join(root, 'scenarios', 'scenario-01', 'attempts', '1', 'committed_result.json'))

    const summary = await runBehavioralTriage({ runDir: root })
    const latest = records(root).at(-1)

    expect(summary.failures).toEqual(expect.arrayContaining([expect.objectContaining({
      code: 'BEHAVIORAL_RESULT_UNREADABLE', result_path: join(root, 'scenarios',
        'scenario-01', 'attempts', '1', 'committed_result.json'),
    })]))
    expect(latest).toMatchObject({ confirmation: 'inconclusive',
      disposition_reason: 'source_authority_invalid' })
    expect(latest.sources).toEqual(expect.arrayContaining([
      expect.objectContaining({ execution: expect.objectContaining({ generation: 1 }),
        source_authority_state: 'invalid', result_path: canonicalPath }),
      expect.objectContaining({ execution: expect.objectContaining({ generation: 2 }),
        source_authority_state: 'valid' }),
    ]))
  })

  it('preserves canonical-only managed current-generation legacy candidate', async () => {
    const root = runDir()
    commitScenario(root, candidate({ generation: 2 }))
    const attemptRoot = join(root, 'scenarios', 'scenario-01', 'attempts', '1')
    mkdirSync(join(attemptRoot, 'scratch'), { recursive: true })
    writeJson(join(attemptRoot, 'result.json'), { status: 'superseded' })

    const summary = await runBehavioralTriage({ runDir: root })

    expect(summary).toMatchObject({ findingCount: 1, rejectedCount: 0 })
    expect(records(root).at(-1).sources[0]).toMatchObject({
      execution: expect.objectContaining({ generation: 2 }),
      result_path: join(root, 'scenarios', 'scenario-01', 'result.json'),
    })
  })

  it.each(['committed_result.json', 'planned_active_receipt.json'])(
    'rejects a dangling %s proof marker instead of using legacy fallback', async (marker) => {
      const root = runDir()
      commitScenario(root, candidate({ generation: 2 }))
      const attemptRoot = join(root, 'scenarios', 'scenario-01', 'attempts', '2')
      mkdirSync(attemptRoot, { recursive: true })
      symlinkSync(join(root, 'missing-proof-target'), join(attemptRoot, marker))

      const summary = await runBehavioralTriage({ runDir: root })

      expect(summary).toMatchObject({ findingCount: 0, rejectedCount: 1,
        failures: [expect.objectContaining({
          code: expect.stringMatching(/^BEHAVIORAL_(RESULT_UNREADABLE|SOURCE_UNCOMMITTED)$/),
        })] })
    },
  )

  it('rejects a resolving committed-result symlink as immutable proof', async () => {
    const root = runDir()
    const result = commitScenario(root, candidate({ generation: 2 }))
    const scenarioRoot = join(root, 'scenarios', 'scenario-01')
    const attemptRoot = join(scenarioRoot, 'attempts', '2')
    const target = join(root, 'matching-result.json')
    writeFileSync(target, canonicalLeanJson(result))
    mkdirSync(attemptRoot, { recursive: true })
    symlinkSync(target, join(attemptRoot, 'committed_result.json'))

    const summary = await runBehavioralTriage({ runDir: root })

    expect(summary).toMatchObject({ findingCount: 0, rejectedCount: 1,
      failures: [expect.objectContaining({ code: 'BEHAVIORAL_SOURCE_UNCOMMITTED' })] })
  })

  it('rejects an unreadable proof-marker state instead of using legacy fallback', async () => {
    const root = runDir()
    commitScenario(root, candidate({ generation: 2 }))
    const attemptRoot = join(root, 'scenarios', 'scenario-01', 'attempts', '2')
    mkdirSync(attemptRoot, { recursive: true })
    writeFileSync(join(attemptRoot, 'committed_result.json'), '{invalid')
    chmodSync(attemptRoot, 0o000)

    let summary
    try { summary = await runBehavioralTriage({ runDir: root }) }
    finally { chmodSync(attemptRoot, 0o700) }

    expect(summary).toMatchObject({ findingCount: 0, rejectedCount: 1,
      failures: [expect.objectContaining({ code: 'BEHAVIORAL_SOURCE_UNCOMMITTED' })] })
  })

  it('rejects a wrong-stage frozen terminal even when the result has no candidates', async () => {
    const root = runDir()
    await commitFrozenScenarioAttempt(root, { generation: 1, status: 'pass', stage: 'review' })

    const summary = await runBehavioralTriage({ runDir: root })

    expect(summary).toMatchObject({ findingCount: 0, rejectedCount: 1,
      failures: [expect.objectContaining({ code: 'BEHAVIORAL_SOURCE_UNCOMMITTED' })] })
  })

  it('replaces a shared missing legacy path with valid frozen generation paths', async () => {
    const root = runDir()
    await commitFrozenScenarioAttempt(root, {
      generation: 1, behavioralCandidates: [candidate({ generation: 1 })],
    })
    await commitFrozenScenarioAttempt(root, {
      generation: 2, behavioralCandidates: [candidate({ generation: 2 })],
    })
    await runBehavioralTriage({ runDir: root })
    const prior = records(root).at(-1)
    const canonicalPath = join(root, 'scenarios', 'scenario-01', 'result.json')
    writeFileSync(join(root, 'behavioral_findings.jsonl'), `${JSON.stringify({ ...prior,
      sources: prior.sources.map((source) => ({ ...source, result_path: canonicalPath })),
    })}\n`)
    rmSync(canonicalPath)

    const summary = await runBehavioralTriage({ runDir: root })
    const latest = records(root).at(-1)

    expect(summary).toMatchObject({ findingCount: 1, inconclusiveCount: 0,
      rejectedCount: 0, failures: [] })
    expect(latest.sources).toEqual(expect.arrayContaining([1, 2].map((generation) => (
      expect.objectContaining({ execution: expect.objectContaining({ generation }),
        source_authority_state: 'valid', result_path: join(root, 'scenarios', 'scenario-01',
          'attempts', String(generation), 'committed_result.json') })))))
  })

  it.each(['missing', 'malformed'])(
    'keeps immutable committed generations readable with %s current meta', async (state) => {
      const root = runDir()
      await commitFrozenScenarioAttempt(root, {
        generation: 1, behavioralCandidates: [candidate({ generation: 1 })],
      })
      const metaPath = join(root, 'scenarios', 'scenario-01', 'meta.json')
      if (state === 'missing') rmSync(metaPath)
      else writeFileSync(metaPath, '{bad-json')

      const summary = await runBehavioralTriage({ runDir: root })
      const finding = records(root).at(-1)

      expect(summary).toMatchObject({ findingCount: 1, inconclusiveCount: 0,
        failures: [expect.objectContaining({ code: 'BEHAVIORAL_SOURCE_UNCOMMITTED' })] })
      expect(finding.sources).toEqual([expect.objectContaining({
        execution: expect.objectContaining({ generation: 1 }),
        source_authority_state: 'valid', result_path: join(root, 'scenarios', 'scenario-01',
          'attempts', '1', 'committed_result.json'),
      })])
    },
  )

  it('downgrades a stored generation after its attempt and terminal disappear', async () => {
    const root = runDir()
    await commitFrozenScenarioAttempt(root, {
      generation: 1, behavioralCandidates: [candidate({ generation: 1 })],
    })
    await commitFrozenScenarioAttempt(root, {
      generation: 2, behavioralCandidates: [candidate({ generation: 2 })],
    })
    await runBehavioralTriage({ runDir: root })
    const prior = records(root).at(-1)
    const canonicalPath = join(root, 'scenarios', 'scenario-01', 'result.json')
    writeFileSync(join(root, 'behavioral_findings.jsonl'), `${JSON.stringify({ ...prior,
      sources: prior.sources.map((source) => ({ ...source, result_path: canonicalPath })),
    })}\n`)
    rmSync(join(root, 'scenarios', 'scenario-01', 'attempts', '1'), {
      recursive: true, force: true })
    const eventsPath = join(root, 'events.jsonl')
    const remainingEvents = readFileSync(eventsPath, 'utf8').trim().split('\n')
      .map(JSON.parse).filter((event) => event.attempt !== 1)
    writeFileSync(eventsPath, `${remainingEvents.map(JSON.stringify).join('\n')}\n`)

    const summary = await runBehavioralTriage({ runDir: root })
    const latest = records(root).at(-1)

    expect(summary).toMatchObject({ findingCount: 1, inconclusiveCount: 1,
      failures: [expect.objectContaining({ code: 'BEHAVIORAL_RESULT_UNREADABLE' })] })
    expect(latest.sources).toEqual(expect.arrayContaining([
      expect.objectContaining({ execution: expect.objectContaining({ generation: 1 }),
        source_authority_state: 'invalid' }),
      expect.objectContaining({ execution: expect.objectContaining({ generation: 2 }),
        source_authority_state: 'valid' }),
    ]))
  })

  it('does not migrate a missing legacy path to different behavior in the same generation', async () => {
    const root = runDir()
    await commitFrozenScenarioAttempt(root, {
      generation: 1, behavioralCandidates: [candidate({ generation: 1,
        expected_behavior: 'New expected behavior', observed_behavior: 'New observation' })],
    })
    await runBehavioralTriage({ runDir: root })
    const current = records(root).at(-1)
    const canonicalPath = join(root, 'scenarios', 'scenario-01', 'result.json')
    const priorFingerprint = 'a'.repeat(64)
    writeFileSync(join(root, 'behavioral_findings.jsonl'), `${JSON.stringify({ ...current,
      fingerprint: priorFingerprint,
      oracle: { description: 'Old oracle', source_ref: 'spec.md#old' },
      expected_behavior: 'Old expected behavior', observed_behavior: 'Old observation',
      sources: current.sources.map((source) => ({ ...source, result_path: canonicalPath })),
    })}\n`)
    rmSync(canonicalPath)

    const summary = await runBehavioralTriage({ runDir: root })
    const prior = records(root).findLast((finding) => finding.fingerprint === priorFingerprint)

    expect(summary).toMatchObject({ findingCount: 2, inconclusiveCount: 1,
      failures: [expect.objectContaining({ code: 'BEHAVIORAL_RESULT_UNREADABLE' })] })
    expect(prior).toMatchObject({ confirmation: 'inconclusive',
      disposition_reason: 'source_authority_invalid', sources: [expect.objectContaining({
        execution: expect.objectContaining({ generation: 1 }),
        source_authority_state: 'invalid', result_path: canonicalPath,
      })] })
  })

  it('reports each missing generation that shared one legacy result path', async () => {
    const root = runDir()
    await commitFrozenScenarioAttempt(root, {
      generation: 1, behavioralCandidates: [candidate({ generation: 1 })],
    })
    await commitFrozenScenarioAttempt(root, {
      generation: 2, behavioralCandidates: [candidate({ generation: 2 })],
    })
    await runBehavioralTriage({ runDir: root })
    const prior = records(root).at(-1)
    const canonicalPath = join(root, 'scenarios', 'scenario-01', 'result.json')
    writeFileSync(join(root, 'behavioral_findings.jsonl'), `${JSON.stringify({ ...prior,
      sources: prior.sources.map((source) => ({ ...source, result_path: canonicalPath })),
    })}\n`)
    rmSync(join(root, 'scenarios', 'scenario-01'), { recursive: true, force: true })

    const summary = await runBehavioralTriage({ runDir: root })
    const missing = summary.failures.filter((item) => item.result_path === canonicalPath)

    expect(missing).toHaveLength(2)
    expect(missing.map((item) => item.scenario_generation.generation).sort()).toEqual([1, 2])
    expect(summary).toMatchObject({ findingCount: 1, inconclusiveCount: 1,
      rejectedCount: 2 })
  })

  it('downgrades a confirmed exact source when committed scenario authority disappears', async () => {
    const root = runDir()
    commitScenario(root, candidate())
    await runBehavioralTriage({ runDir: root })
    const initial = records(root).at(-1)
    const evidence = writeConfirmationEvidence(root, initial)
    writeJson(join(root, 'control', 'behavioral_dispositions.jsonl'),
      confirmationDecision(initial, evidence))
    await runBehavioralTriage({ runDir: root })
    expect(records(root).at(-1)).toMatchObject({ confirmation: 'confirmed' })
    rmSync(join(root, 'context', 'execution_policy_commit.json'))

    const summary = await runBehavioralTriage({ runDir: root })
    const latest = records(root).filter((finding) => finding.fingerprint === initial.fingerprint).at(-1)

    expect(summary).toMatchObject({ findingCount: 1, inconclusiveCount: 1,
      rejectedCount: 1, failures: [expect.objectContaining({
        code: 'BEHAVIORAL_SOURCE_AUTHORITY_INVALID',
      })] })
    expect(latest).toMatchObject({ fingerprint: initial.fingerprint,
      confirmation: 'inconclusive', disposition_reason: 'source_authority_invalid',
      sources: [expect.objectContaining({ source_authority_state: 'invalid' })] })
    expect(latest).not.toHaveProperty('confirmation_evidence')
  })

  it.each(['absent', 'dangling'])(
    'rejects first-run partial policy with %s commit pointer', async (pointerState) => {
      const root = runDir()
      commitScenario(root, candidate())
      const pointerPath = join(root, 'context', 'execution_policy_commit.json')
      rmSync(pointerPath)
      if (pointerState === 'dangling') symlinkSync(
        join(root, 'missing-policy-pointer-target'), pointerPath)

      const summary = await runBehavioralTriage({ runDir: root })

      expect(summary).toMatchObject({ written: false, findingCount: 0,
        inconclusiveCount: 0, rejectedCount: 1, failures: [expect.objectContaining({
          code: 'BEHAVIORAL_SOURCE_AUTHORITY_INVALID',
        })] })
      expect(existsSync(join(root, 'behavioral_findings.jsonl'))).toBe(false)
    },
  )

  it.each(['json-null', 'dangling'])(
    'rejects first-run partial policy with %s manifest entry', async (manifestState) => {
      const root = runDir()
      commitScenario(root, candidate())
      rmSync(join(root, 'context', 'execution_policy_commit.json'))
      const manifestPath = join(root, 'coverage_execution_manifest.json')
      if (manifestState === 'json-null') writeJson(manifestPath, null)
      else {
        rmSync(manifestPath)
        symlinkSync(join(root, 'missing-manifest-target'), manifestPath)
      }

      const summary = await runBehavioralTriage({ runDir: root })

      expect(summary).toMatchObject({ written: false, findingCount: 0,
        inconclusiveCount: 0, rejectedCount: 1, failures: [expect.objectContaining({
          code: 'BEHAVIORAL_SOURCE_AUTHORITY_INVALID',
        })] })
      expect(existsSync(join(root, 'behavioral_findings.jsonl'))).toBe(false)
    },
  )

  it('downgrades confirmed behavior when exact candidate evidence disappears', async () => {
    const root = runDir()
    const scenario = candidate()
    const auxId = `aux-${'9'.repeat(64)}`
    const auxiliary = candidate({ generation: 1, unitKind: 'auxiliary', unitId: auxId,
      evidenceRef: `auxiliary/${auxId}/attempts/1/evidence/after.json` })
    commitScenario(root, scenario)
    commitAuxiliary(root, { original: auxiliary })
    await runBehavioralTriage({ runDir: root })
    const initial = records(root).at(-1)
    const evidence = writeConfirmationEvidence(root, initial)
    writeJson(join(root, 'control', 'behavioral_dispositions.jsonl'),
      confirmationDecision(initial, evidence))
    await runBehavioralTriage({ runDir: root })
    expect(records(root).at(-1)).toMatchObject({ confirmation: 'confirmed' })
    rmSync(join(root, scenario.evidence_refs[0]))

    const summary = await runBehavioralTriage({ runDir: root })
    const latest = records(root).filter((finding) => finding.fingerprint === initial.fingerprint).at(-1)

    expect(summary).toMatchObject({ findingCount: 1, inconclusiveCount: 1,
      appendedCount: 1, rejectedCount: 0, failures: [] })
    expect(latest).toMatchObject({ fingerprint: initial.fingerprint, occurrences: 2,
      confirmation: 'inconclusive', disposition_reason: 'evidence_missing' })
    expect(latest.sources).toEqual(expect.arrayContaining([
      expect.objectContaining({ execution: scenario.execution }),
      expect.objectContaining({ execution: auxiliary.execution }),
    ]))
    expect(latest).not.toHaveProperty('confirmation_evidence')
  })

  it('downgrades a confirmed exact source when dispatch scope changes', async () => {
    const root = runDir()
    commitScenario(root, candidate())
    await runBehavioralTriage({ runDir: root })
    const initial = records(root).at(-1)
    const evidence = writeConfirmationEvidence(root, initial)
    writeJson(join(root, 'control', 'behavioral_dispositions.jsonl'),
      confirmationDecision(initial, evidence))
    await runBehavioralTriage({ runDir: root })
    expect(records(root).at(-1)).toMatchObject({ confirmation: 'confirmed' })
    const dispatchPath = join(root, 'dispatch', 'stage_pool_requests.json')
    const dispatches = JSON.parse(readFileSync(dispatchPath, 'utf8'))
    writeJson(dispatchPath, dispatches.map((dispatch) => ({ ...dispatch,
      account_username: 'account-elsewhere' })))

    const summary = await runBehavioralTriage({ runDir: root })
    const latest = records(root).filter((finding) => finding.fingerprint === initial.fingerprint).at(-1)

    expect(summary).toMatchObject({ findingCount: 1, inconclusiveCount: 1,
      appendedCount: 1, rejectedCount: 0, failures: [] })
    expect(latest).toMatchObject({ fingerprint: initial.fingerprint,
      confirmation: 'inconclusive', disposition_reason: 'scope_authority_mismatch' })
    expect(latest).not.toHaveProperty('confirmation_evidence')
  })

  it.each([
    ['duplicate', 'execution'], ['wrong-stage', 'review'],
  ])('rejects %s scenario terminal', async (kind, stage) => {
    const root = runDir()
    commitScenario(root, candidate({ generation: 1 }))
    const path = join(root, 'events.jsonl')
    if (stage !== 'execution') {
      const event = JSON.parse(readFileSync(path, 'utf8'))
      writeFileSync(path, `${JSON.stringify({ ...event, stage })}\n`)
    }
    if (kind === 'duplicate') {
      writeFileSync(path, `${readFileSync(path, 'utf8')}${readFileSync(path, 'utf8')}`)
    }

    const summary = await runBehavioralTriage({ runDir: root })

    expect(summary).toMatchObject({ findingCount: 0, rejectedCount: 1,
      failures: [expect.objectContaining({ code: 'BEHAVIORAL_SOURCE_UNCOMMITTED' })] })
  })
})
