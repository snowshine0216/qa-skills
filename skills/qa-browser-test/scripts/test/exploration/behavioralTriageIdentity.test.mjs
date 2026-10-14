import { describe, expect, it } from 'vitest'
import { computeBehavioralFingerprint } from '../../lib/defect-detection/defectFingerprint.mjs'
import {
  confirmBehavioralFinding, disproveBehavioralFinding, triageBehavioralCandidates,
} from '../../lib/exploration/behavioralTriage.mjs'

const fingerprint = 'a'.repeat(64)
const scope = { environment_build: 'build-17', account: 'mstr1', prerequisite_ids: ['fixture-7'] }
const candidate = (overrides = {}) => ({
  schema_version: 'qbt-behavioral-candidate/v1', source: 'assertion',
  oracle: { description: 'Saving keeps the selector targeted', source_ref: 'spec.md#save' },
  expected_behavior: 'Selector remains targeted after save',
  observed_behavior: 'Selector targets every element after save',
  reproduction_steps: ['Open dashboard', 'Save dossier'],
  evidence_refs: ['scenarios/scenario-01/screenshots/after.png'],
  execution: { run_id: 'run-1', unit_kind: 'scenario', unit_id: 'scenario-01',
    generation: 1, source_fingerprint: fingerprint },
  scope, confirmation: 'candidate', ...overrides,
})

describe('behavioral triage identity', () => {
  it('deduplicates wording drift but separates oracle, build, and account scope', () => {
    const base = candidate()
    const wording = candidate({ message: 'A differently worded symptom' })
    const oracle = candidate({ oracle: { description: 'Undo restores the selector', source_ref: 'spec.md#undo' } })
    const build = candidate({ scope: { ...scope, environment_build: 'build-18' } })
    const account = candidate({ scope: { ...scope, account: 'mstr2' } })
    const triaged = triageBehavioralCandidates([base, wording, oracle, build, account].map((item) => ({
      candidate: item, authoritativeScope: item.scope,
    })), { detectedAt: '2026-09-24T01:00:00.000Z' })

    expect(triaged.failures).toEqual([])
    expect(triaged.findings).toHaveLength(4)
    expect(triaged.findings[0]).toMatchObject({ confirmation: 'candidate', occurrences: 1 })
    expect(computeBehavioralFingerprint(base, scope)).toBe(computeBehavioralFingerprint(wording, scope))
    expect(new Set(triaged.findings.map((finding) => finding.fingerprint)).size).toBe(4)
  })

  it('requires a sourced oracle and clean-baseline reproduction for parent confirmation', () => {
    const source = candidate()
    const [finding] = triageBehavioralCandidates([{ candidate: source, authoritativeScope: source.scope }], {
      detectedAt: '2026-09-24T01:00:00.000Z',
    }).findings
    const insufficient = confirmBehavioralFinding(finding, {
      authored_by: 'parent', reproduced: true, evidence_refs: [], source_ref: 'repro.md#baseline',
    })
    const confirmed = confirmBehavioralFinding(finding, {
      authored_by: 'parent', reproduced: true,
      source_sha256: 'b'.repeat(64),
      evidence_refs: ['confirmations/clean-baseline.json'], source_ref: 'repro.md#baseline',
    })

    expect(insufficient).toMatchObject({ confirmation: 'inconclusive',
      disposition_reason: 'confirmation_evidence_invalid' })
    expect(confirmed).toMatchObject({ confirmation: 'confirmed', confirmation_evidence: {
      authored_by: 'parent', reproduced: true, source_ref: 'repro.md#baseline',
    } })
    expect(disproveBehavioralFinding(finding, { authored_by: 'parent', reason: 'healthy control',
      evidence_refs: ['confirmations/healthy-control.json'], source_ref: 'repro.md#control' }))
      .toMatchObject({ confirmation: 'disproved', disposition_reason: 'healthy control' })
  })
})
