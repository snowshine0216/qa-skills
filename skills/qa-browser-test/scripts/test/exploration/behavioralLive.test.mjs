import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { readLiveProgress } from '../../lib/execution-control/liveProgressRepository.mjs'

const scope = { environment_build: 'build-17', account: 'mstr1', prerequisite_ids: ['fixture-7'] }
const baseFinding = (id, confirmation) => {
  const parentEvidence = { authored_by: 'parent', source_ref: 'repro.md#clean-baseline',
    evidence_refs: [`confirmations/${id}.json`] }
  const disposition = confirmation === 'confirmed'
    ? { confirmation_evidence: { ...parentEvidence, reproduced: true } }
    : confirmation === 'disproved'
      ? { disposition_reason: 'clean baseline matches expected behavior',
        disposition_evidence: { ...parentEvidence, reason: 'clean baseline matches expected behavior' } }
      : {}
  return { schema_version: 'qbt-behavioral-finding/v1', fingerprint: id.repeat(64),
    source: 'assertion',
    oracle: { description: 'Saving keeps the selector targeted', source_ref: 'spec.md#save' },
    expected_behavior: 'Selector remains targeted after save',
    observed_behavior: 'Selector targets every element after save',
    reproduction_steps: ['Open dashboard', 'Save dossier'], scope, claimed_scope: scope,
    confirmation, occurrences: 1,
    sources: [{ candidate_source: 'assertion',
      execution: { run_id: 'run-1', unit_kind: 'scenario', unit_id: 'scenario-01', generation: 1,
        source_fingerprint: 'f'.repeat(64) },
      evidence_refs: [`scenarios/scenario-01/screenshots/${id}.png`],
      result_path: 'scenarios/scenario-01/result.json' }],
    first_detected_at: '2026-09-24T01:00:00.000Z',
    last_detected_at: '2026-09-24T01:00:00.000Z', ...disposition }
}

function runFixture() {
  const runDir = mkdtempSync(join(tmpdir(), 'behavioral-live-'))
  mkdirSync(join(runDir, 'scenarios', 'scenario-01'), { recursive: true })
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({
    run_id: 'run-1', scenarios: [{ id: 'scenario-01', status: 'pass' }],
  }))
  writeFileSync(join(runDir, 'scenarios', 'scenario-01', 'result.json'), JSON.stringify({
    scenario_id: 'scenario-01', status: 'pass',
    behavioral_candidates: [{ marker: 'raw-candidate-must-not-bypass-stage-8' }],
  }))
  writeFileSync(join(runDir, 'scenarios', 'scenario-01', 'findings.jsonl'), '')
  return runDir
}

describe('live behavioral findings', () => {
  it('projects triaged behavioral states without planned credit or raw-candidate bypass', () => {
    const runDir = runFixture()
    const rows = [baseFinding('a', 'candidate'), baseFinding('b', 'confirmed'),
      baseFinding('c', 'inconclusive'), baseFinding('d', 'disproved')]
    writeFileSync(join(runDir, 'behavioral_findings.jsonl'), `${rows.map(JSON.stringify).join('\n')}\n`)
    const progress = readLiveProgress(runDir, { now: '2026-09-24T02:00:00.000Z' })
    expect(progress.behavioral_findings).toMatchObject({
      availability: 'available',
      counts: { candidate: 1, confirmed: 1, inconclusive: 1, disproved: 1 },
      errors: [], evidence_path: join(runDir, 'behavioral_findings.jsonl'),
    })
    expect(progress.behavioral_findings.records).toHaveLength(4)
    expect(progress.behavioral_findings.records[0]).toMatchObject({
      confirmation: 'candidate', source: 'assertion', oracle: rows[0].oracle,
      expected_behavior: rows[0].expected_behavior, observed_behavior: rows[0].observed_behavior,
      reproduction_steps: rows[0].reproduction_steps, scope,
      sources: [{ evidence_refs: ['scenarios/scenario-01/screenshots/a.png'] }],
    })
    expect(progress.coverage.scenarios).toMatchObject({ total: 1, status_counts: { pass: 1 } })
    expect(progress.coverage.units).toMatchObject({ total: 1, status_counts: { pass: 1 } })
    expect(JSON.stringify(progress.behavioral_findings)).not.toContain('raw-candidate-must-not-bypass-stage-8')
    expect(progress.source_versions.behavioral_findings).toMatchObject({
      path: 'behavioral_findings.jsonl', state: 'available', cursor: 4,
      schema: 'qbt-behavioral-finding/v1',
    })
  })

  it('shows a missing typed store as unavailable without reading raw candidates', () => {
    const runDir = runFixture()
    const progress = readLiveProgress(runDir)
    expect(progress.behavioral_findings).toEqual({ availability: 'unavailable', counts: null, records: [],
      errors: [], evidence_path: join(runDir, 'behavioral_findings.jsonl') })
    expect(progress.input_errors).toEqual([])
    expect(JSON.stringify(progress.behavioral_findings)).not.toContain('raw-candidate-must-not-bypass-stage-8')
  })

  it('shows a malformed typed store as partial and retains only valid typed records', () => {
    const runDir = runFixture()
    writeFileSync(join(runDir, 'behavioral_findings.jsonl'), [
      JSON.stringify(baseFinding('a', 'candidate')),
      JSON.stringify({ ...baseFinding('b', 'confirmed'), schema_version: 'forged' }),
      '{broken-json',
    ].join('\n') + '\n')
    const progress = readLiveProgress(runDir)
    expect(progress.behavioral_findings).toMatchObject({
      availability: 'partial',
      counts: { candidate: 1, confirmed: 0, inconclusive: 0, disproved: 0 },
      records: [expect.objectContaining({ fingerprint: 'a'.repeat(64), confirmation: 'candidate' })],
      errors: [expect.objectContaining({ kind: 'invalid_record', line: 2 }),
        expect.objectContaining({ kind: 'corrupt', line: 3 })],
    })
    expect(progress.input_errors).toContainEqual(expect.objectContaining({
      source: 'behavioral_findings.jsonl', kind: 'invalid_record', line: 2,
    }))
    expect(progress.input_errors).toContainEqual(expect.objectContaining({
      source: 'behavioral_findings.jsonl', kind: 'corrupt', line: 3,
    }))
    expect(progress.control_state).toBe('needs_attention')
  })

  it('does not project an observed empty store as a known zero', () => {
    const runDir = runFixture()
    writeFileSync(join(runDir, 'behavioral_findings.jsonl'), '')
    const progress = readLiveProgress(runDir)
    expect(progress.behavioral_findings).toEqual({ availability: 'partial', counts: null, records: [],
      errors: [expect.objectContaining({ kind: 'invalid_store' })],
      evidence_path: join(runDir, 'behavioral_findings.jsonl') })
    expect(progress.input_errors).toContainEqual(expect.objectContaining({
      source: 'behavioral_findings.jsonl', kind: 'invalid_store',
    }))
  })

  it('retains an inconclusive finding whose authoritative scope is unavailable', () => {
    const runDir = runFixture()
    const finding = { ...baseFinding('c', 'inconclusive'), scope: null,
      disposition_reason: 'scope_authority_missing' }
    writeFileSync(join(runDir, 'behavioral_findings.jsonl'), `${JSON.stringify(finding)}\n`)
    const progress = readLiveProgress(runDir)
    expect(progress.behavioral_findings).toMatchObject({ availability: 'available',
      counts: { candidate: 0, confirmed: 0, inconclusive: 1, disproved: 0 },
      records: [expect.objectContaining({ confirmation: 'inconclusive', scope: null,
        claimed_scope: scope, disposition_reason: 'scope_authority_missing' })] })
  })

  it('uses the latest typed state for an append-only finding fingerprint', () => {
    const runDir = runFixture()
    const candidate = baseFinding('a', 'candidate')
    const confirmed = { ...baseFinding('a', 'confirmed'), occurrences: 2 }
    writeFileSync(join(runDir, 'behavioral_findings.jsonl'),
      `${JSON.stringify(candidate)}\n${JSON.stringify(confirmed)}\n`)

    const progress = readLiveProgress(runDir)

    expect(progress.behavioral_findings).toMatchObject({
      counts: { candidate: 0, confirmed: 1, inconclusive: 0, disproved: 0 },
      records: [expect.objectContaining({ confirmation: 'confirmed', occurrences: 2 })],
    })
  })

  it('rejects a terminal finding with zero occurrences like the Stage 8 validator', () => {
    const runDir = runFixture()
    writeFileSync(join(runDir, 'behavioral_findings.jsonl'),
      `${JSON.stringify({ ...baseFinding('a', 'confirmed'), occurrences: 0 })}\n`)

    const progress = readLiveProgress(runDir)

    expect(progress.behavioral_findings).toMatchObject({ availability: 'partial', counts: null,
      records: [], errors: [expect.objectContaining({ kind: 'invalid_record', line: 1 })] })
  })

  it('lets a newer invalid state suppress a stale terminal claim for the same fingerprint', () => {
    const runDir = runFixture()
    const confirmed = baseFinding('a', 'confirmed')
    const invalidLatest = { ...confirmed, occurrences: 0, last_detected_at: '2026-09-24T02:00:00.000Z' }
    writeFileSync(join(runDir, 'behavioral_findings.jsonl'),
      `${JSON.stringify(confirmed)}\n${JSON.stringify(invalidLatest)}\n`)

    const progress = readLiveProgress(runDir)

    expect(progress.behavioral_findings).toMatchObject({ availability: 'partial', counts: null,
      records: [], errors: [expect.objectContaining({ kind: 'invalid_record', line: 2 })] })
    expect(JSON.stringify(progress.behavioral_findings)).not.toContain('"confirmation":"confirmed"')
  })

  it('distinguishes an unreadable existing store from an absent store', () => {
    const runDir = runFixture()
    mkdirSync(join(runDir, 'behavioral_findings.jsonl'))

    const progress = readLiveProgress(runDir)

    expect(progress.behavioral_findings).toMatchObject({ availability: 'partial', counts: null,
      records: [], errors: [expect.objectContaining({ source: 'behavioral_findings.jsonl', kind: 'unreadable' })],
      evidence_path: join(runDir, 'behavioral_findings.jsonl') })
    expect(progress.source_versions.behavioral_findings.state).toBe('unreadable')
  })

  it('rejects forged terminal states without parent disposition evidence', () => {
    const runDir = runFixture()
    const confirmed = { ...baseFinding('a', 'confirmed'), confirmation_evidence: undefined }
    const disproved = { ...baseFinding('b', 'disproved'), disposition_evidence: undefined }
    writeFileSync(join(runDir, 'behavioral_findings.jsonl'),
      `${JSON.stringify(confirmed)}\n${JSON.stringify(disproved)}\n`)

    const progress = readLiveProgress(runDir)

    expect(progress.behavioral_findings).toMatchObject({ availability: 'partial', counts: null, records: [],
      errors: [expect.objectContaining({ kind: 'invalid_record' }),
        expect.objectContaining({ kind: 'invalid_record' })],
      evidence_path: join(runDir, 'behavioral_findings.jsonl') })
    expect(progress.input_errors.filter((error) => error.source === 'behavioral_findings.jsonl'))
      .toHaveLength(2)
  })
})
