import { afterEach, describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { writeFindingsSummaryArtifact } from '../../lib/run-reporting/findingsSummaryArtifact.mjs'

const roots = []
const runId = 'behavioral-report-validation'
const sourceFingerprint = 'a'.repeat(64)
const scope = { environment_build: 'build-17', account: 'mstr1', prerequisite_ids: ['fixture-7'] }

function makeRun() {
  const runDir = mkdtempSync(join(tmpdir(), 'behavioral-report-validation-'))
  const strategyDir = join(runDir, 'strategy-test')
  roots.push(runDir)
  mkdirSync(strategyDir, { recursive: true })
  writeFileSync(join(strategyDir, 'findings.jsonl'), '')
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({ strategy_test_run_dir: strategyDir }))
  return runDir
}

function finding(fingerprint, confirmation = 'candidate', overrides = {}) {
  return {
    schema_version: 'qbt-behavioral-finding/v1', fingerprint: fingerprint.repeat(64),
    source: 'assertion', oracle: { description: 'Save persists', source_ref: 'spec.md#save' },
    expected_behavior: 'Save persists', observed_behavior: 'Save reset',
    reproduction_steps: ['Save', 'Reopen'], scope, claimed_scope: scope, confirmation,
    occurrences: 1, sources: [{ candidate_source: 'assertion',
      execution: { run_id: runId, unit_kind: 'scenario', unit_id: 'scenario-01',
        generation: 1, source_fingerprint: sourceFingerprint },
      evidence_refs: ['scenarios/scenario-01/screenshots/after.png'],
      result_path: 'scenarios/scenario-01/result.json' }], ...overrides,
  }
}

const writeStore = (runDir, records) => writeFileSync(join(runDir, 'behavioral_findings.jsonl'),
  records.map(JSON.stringify).join('\n') + (records.length > 0 ? '\n' : ''))

const writeStatus = (runDir, behavioralTriage) => writeFileSync(
  join(runDir, 'defect_candidates_triage.json'), JSON.stringify({ schema_version: 1,
    behavioral_triage: behavioralTriage }))

afterEach(() => roots.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true })))

describe('behavioral report typed-store validation', () => {
  it('gates current findings on successful exact Stage 8 status while retaining legacy reads', async () => {
    const runDir = makeRun()
    const records = [finding('a')]
    writeStore(runDir, records)
    const bytes = readFileSync(join(runDir, 'behavioral_findings.jsonl'), 'utf8')

    expect((await writeFindingsSummaryArtifact(runDir)).behavioral_findings.availability)
      .toBe('available')
    writeStatus(runDir, { status: 'failed', store_sha256: sha256Bytes(bytes), store_cursor: 1,
      failures: [{ code: 'BEHAVIORAL_TRIAGE_FAILED', detail: 'scan failed' }] })
    expect((await writeFindingsSummaryArtifact(runDir)).behavioral_findings)
      .toMatchObject({ availability: 'partial', counts: null, records: [] })
    writeStatus(runDir, { finding_count: 1, failures: [
      { code: 'BEHAVIORAL_TRIAGE_FAILED', detail: 'legacy scan failed' },
    ] })
    expect((await writeFindingsSummaryArtifact(runDir)).behavioral_findings)
      .toMatchObject({ availability: 'partial', counts: null, records: [] })
    writeStatus(runDir, { status: 'succeeded', store_sha256: 'f'.repeat(64), store_cursor: 1,
      failures: [] })
    expect((await writeFindingsSummaryArtifact(runDir)).behavioral_findings)
      .toMatchObject({ availability: 'partial', counts: null, records: [] })
    writeStatus(runDir, { status: 'succeeded', store_sha256: sha256Bytes(bytes), store_cursor: 1,
      failures: [] })
    expect((await writeFindingsSummaryArtifact(runDir)).behavioral_findings)
      .toMatchObject({ availability: 'available', counts: expect.objectContaining({ candidate: 1 }) })
    writeStatus(runDir, { status: 'succeeded', store_sha256: sha256Bytes(bytes), store_cursor: 1,
      failures: [{ code: 'BEHAVIORAL_TRIAGE_FAILED', detail: 'contradictory success' }] })
    expect((await writeFindingsSummaryArtifact(runDir)).behavioral_findings)
      .toMatchObject({ availability: 'partial', counts: null, records: [] })
    writeFileSync(join(runDir, 'defect_candidates_triage.json'), JSON.stringify({ schema_version: 1 }))
    expect((await writeFindingsSummaryArtifact(runDir)).behavioral_findings)
      .toMatchObject({ availability: 'partial', counts: null, records: [] })
    writeFileSync(join(runDir, 'defect_candidates_triage.json'), JSON.stringify({ schema_version: 1,
      triaged_at: '2026-09-24T00:00:00.000Z', behavioral_triage: { failures: [] } }))
    expect((await writeFindingsSummaryArtifact(runDir)).behavioral_findings)
      .toMatchObject({ availability: 'partial', counts: null, records: [] })
    writeFileSync(join(runDir, 'defect_candidates_triage.json'), JSON.stringify({ schema_version: 1,
      triaged_at: '2026-09-24T00:00:00.000Z', counts: { raw_candidates: 0,
        valid_candidates: 0, allowlisted_candidates: 0, deduplicated_candidates: 0,
        fallback_suppressed_candidates: 0, surviving_product_defect_candidates: 0,
        triage_failures: 0 }, scenarios: [], triage_failures: [], groups: [],
      behavioral_triage: { finding_count: 1, inconclusive_count: 0, rejected_count: 0,
        failures: [] } }))
    expect((await writeFindingsSummaryArtifact(runDir)).behavioral_findings)
      .toMatchObject({ availability: 'available', counts: expect.objectContaining({ candidate: 1 }) })
  })

  it('rejects terminal behavioral states without parent evidence', async () => {
    const runDir = makeRun()
    writeStore(runDir, [finding('e', 'confirmed', { confirmation_evidence: undefined })])

    const summary = await writeFindingsSummaryArtifact(runDir)

    expect(summary.behavioral_findings).toMatchObject({ availability: 'partial', counts: null, records: [] })
    expect(summary.behavioral_findings.errors).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: 'invalid_record', line: 1 }),
    ]))
  })

  it('retains unavailable-scope inconclusive and projects only the latest fingerprint state', async () => {
    const runDir = makeRun()
    const confirmed = finding('a', 'confirmed', { occurrences: 2, confirmation_evidence: {
      authored_by: 'parent', source_ref: 'repro.md#clean',
      evidence_refs: ['confirmations/clean.json'], reproduced: true } })
    const scopeUnknown = finding('b', 'inconclusive', { scope: null,
      disposition_reason: 'scope_authority_missing' })
    writeStore(runDir, [finding('a'), confirmed, scopeUnknown])

    const summary = await writeFindingsSummaryArtifact(runDir)

    expect(summary.behavioral_findings).toMatchObject({ availability: 'available',
      counts: { candidate: 0, confirmed: 1, inconclusive: 1, disproved: 0 } })
    expect(summary.behavioral_findings.records).toEqual([
      expect.objectContaining({ fingerprint: 'a'.repeat(64), confirmation: 'confirmed', occurrences: 2 }),
      expect.objectContaining({ fingerprint: 'b'.repeat(64), confirmation: 'inconclusive', scope: null }),
    ])
  })

  it('does not turn empty or wholly invalid typed stores into known zero counts', async () => {
    const empty = makeRun()
    writeStore(empty, [])
    expect((await writeFindingsSummaryArtifact(empty)).behavioral_findings)
      .toMatchObject({ availability: 'partial', counts: null, records: [] })

    const invalid = makeRun()
    writeStore(invalid, [finding('1', 'candidate', { source: 'forged' }),
      finding('2', 'candidate', { oracle: { description: '', source_ref: '' } }),
      finding('3', 'candidate', { reproduction_steps: [] }),
      finding('4', 'candidate', { scope: {}, claimed_scope: {} })])
    const projection = (await writeFindingsSummaryArtifact(invalid)).behavioral_findings
    expect(projection).toMatchObject({ availability: 'partial', counts: null, records: [] })
    expect(projection.errors).toHaveLength(4)
  })
})
