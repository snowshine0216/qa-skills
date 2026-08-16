import { describe, expect, it } from 'vitest'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  FOUNDATIONAL_CHECK_IDS,
  buildFoundationalReadinessCertificate,
  validateContradictionAdjudication,
  validateFoundationalCoverage,
  validateRequiredAnalogGates,
  evaluateFoundationalReadiness,
  validateFoundationalReadinessCertificate,
} from '../../lib/reviewContracts/foundationalReadinessContract.mjs'
import {
  ownerForCoveragePreservation,
  ownerForRequiredAnalogGates,
} from '../../lib/reviewContracts/foundationalFailureOwnership.mjs'
import {
  assertPhase5FoundationReady,
  writeFoundationalReadinessCertificate,
} from '../../lib/reviewContracts/foundationalReadinessStore.mjs'
import {
  buildFoundationalEvidenceInputs,
  listContextAuditRequirements,
  refreshFoundationalEvidenceInputs,
} from '../../lib/reviewContracts/foundationalEvidenceInputs.mjs'

const PASS = { ok: true, failures: [] }

function validInput(overrides = {}) {
  return {
    featureId: 'FEAT-1',
    draftPath: 'drafts/qa_plan_phase5a_r2.md',
    draftContent: 'accepted phase5a draft\n',
    ledgerPath: 'context/coverage_ledger_FEAT-1.json',
    ledgerContent: '{"candidates":[]}\n',
    evidenceInputs: [
      { role: 'context_inventory', kind: 'context_inventory', path: 'context/*.md', content: '[]' },
      { role: 'review_notes', kind: 'file', path: 'context/review_notes.md', content: 'notes' },
      { role: 'prior_draft', kind: 'file', path: 'drafts/prior.md', content: 'prior' },
      { role: 'preservation_audit', kind: 'file', path: 'audit.json', content: '{}' },
      { role: 'risk_traceability', kind: 'file', path: 'risk.json', content: '{}' },
    ],
    results: Object.fromEntries(FOUNDATIONAL_CHECK_IDS.map((id) => [id, PASS])),
    ...overrides,
  }
}

describe('foundational readiness contract', () => {
  it('keeps generated validation feedback outside the audited foundation inputs', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'qpo-foundation-feedback-'))
    try {
      mkdirSync(join(runDir, 'context'), { recursive: true })
      mkdirSync(join(runDir, 'drafts'), { recursive: true })
      writeFileSync(join(runDir, 'context', 'jira_issue_FEAT-1.md'), '## Acceptance criteria\n- source contract\n')
      writeFileSync(join(runDir, 'context', 'validator_feedback_phase5a_FEAT-1.md'), '## Failures\n- repair this\n')
      writeFileSync(join(runDir, 'context', 'phase5a_round_feedback.md'), '## Failures\n- retry this\n')
      writeFileSync(join(runDir, 'context', 'review_notes_FEAT-1.md'), 'review notes\n')
      writeFileSync(join(runDir, 'drafts', 'qa_plan_phase4_5_r1.md'), 'prior draft\n')
      writeFileSync(join(runDir, 'coverage_preservation_audit_phase5a_r1.json'), '{}\n')
      writeFileSync(join(runDir, 'context', 'risk_traceability_FEAT-1.json'), '{}\n')

      await expect(listContextAuditRequirements(runDir)).resolves.toEqual([
        'context/jira_issue_FEAT-1.md::## Acceptance criteria',
      ])
      const inputs = await buildFoundationalEvidenceInputs({
        runDir, featureId: 'FEAT-1', round: 1,
        beforePath: join(runDir, 'drafts', 'qa_plan_phase4_5_r1.md'),
        reviewNotesPath: join(runDir, 'context', 'review_notes_FEAT-1.md'),
      })
      expect(inputs.map((row) => row.path).join('\n')).not.toMatch(/validator_feedback|round_feedback/)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('binds optional absence but fails closed when present evidence disappears', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'qpo-foundation-missing-'))
    try {
      mkdirSync(join(runDir, 'context'), { recursive: true })
      mkdirSync(join(runDir, 'drafts'), { recursive: true })
      const reviewNotesPath = join(runDir, 'context', 'review.md')
      const beforePath = join(runDir, 'drafts', 'prior.md')
      writeFileSync(reviewNotesPath, 'review\n')
      writeFileSync(beforePath, 'prior\n')
      const inputs = await buildFoundationalEvidenceInputs({
        runDir, featureId: 'FEAT-1', round: 1,
        beforePath, reviewNotesPath,
      })
      const preservation = inputs.find((row) => row.role === 'preservation_audit')
      expect(preservation).toMatchObject({ kind: 'optional_file', absent: true, content: '' })
      await expect(refreshFoundationalEvidenceInputs(runDir, inputs)).resolves.toEqual(inputs)

      writeFileSync(preservation.path, '')
      const appeared = await refreshFoundationalEvidenceInputs(runDir, inputs)
      expect(appeared.find((row) => row.role === 'preservation_audit'))
        .toMatchObject({ kind: 'optional_file', absent: false, content: '' })

      writeFileSync(preservation.path, '{}\n')
      const presentInputs = await buildFoundationalEvidenceInputs({
        runDir, featureId: 'FEAT-1', round: 1, beforePath, reviewNotesPath,
      })
      expect(presentInputs.find((row) => row.role === 'preservation_audit'))
        .toMatchObject({ kind: 'optional_file', absent: false, content: '{}\n' })
      rmSync(preservation.path)
      await expect(refreshFoundationalEvidenceInputs(runDir, presentInputs))
        .rejects.toThrow(/preservation_audit.*ENOENT/)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it.each([
    ['source_ledger_accounting', 'context audit omission'],
    ['contradiction_adjudication', 'unadjudicated contradiction'],
    ['required_analog_gates', 'open analog gate'],
    ['standard_checklist_shape', 'standard checklist shape drift'],
    ['foundational_coverage', 'integration/i18n/regression gap'],
    ['coverage_preservation', 'prior-round coverage loss'],
    ['executable_language', 'non-executable expected result'],
  ])('refuses readiness when %s fails', (checkId, failure) => {
    const input = validInput()
    const readiness = evaluateFoundationalReadiness({
      ...input,
      results: { ...input.results, [checkId]: { ok: false, failures: [failure] } },
    })

    expect(readiness.ok).toBe(false)
    expect(readiness.checks.find((check) => check.id === checkId)).toMatchObject({
      status: 'fail',
      failures: [failure],
    })
  })

  it('builds a digest-bound certificate that validates at both phase boundaries', () => {
    const input = validInput()
    const readiness = evaluateFoundationalReadiness(input)
    const certificate = buildFoundationalReadinessCertificate(input, readiness)

    expect(readiness.ok).toBe(true)
    expect(certificate.checks).toHaveLength(FOUNDATIONAL_CHECK_IDS.length)
    expect(validateFoundationalReadinessCertificate(certificate, input)).toEqual({
      ok: true,
      failures: [],
      warnings: [],
    })
  })

  it('accepts the valid dynamic owner for draft-backed and reviewer-backed checks', () => {
    const input = validInput({
      results: {
        ...validInput().results,
        required_analog_gates: { owner: 'phase5a-refactor', result: PASS },
        coverage_preservation: { owner: 'phase5a-reviewer', result: PASS },
      },
    })
    const certificate = buildFoundationalReadinessCertificate(input, evaluateFoundationalReadiness(input))

    expect(validateFoundationalReadinessCertificate(certificate, input).ok).toBe(true)
  })

  it('derives analog, contradiction, and integration/i18n/regression prerequisites from real artifacts', () => {
    const ledger = {
      candidates: [{ knowledge_pack_row_id: 'ANALOG-1', row_type: 'analog_gate', required_gate: true, status: 'unmapped' }],
      risk_vectors: [{ id: 'risk_11111111' }],
      contradictions: [{ id: 'contra-1', risk_id: 'risk_missing' }],
    }
    expect(validateRequiredAnalogGates(ledger, 'draft without analog').failures).toContain(
      'Required analog gate remains unresolved: ANALOG-1',
    )
    expect(validateContradictionAdjudication(ledger).failures).toContain(
      'Contradiction contra-1 is not adjudicated by an existing risk vector: risk_missing',
    )

    const notes = [
      '## Section Review Checklist',
      '| section | checkpoint | status | evidence | required_action |',
      '| --- | --- | --- | --- | --- |',
      '| Core Functional Flows | Checkpoint 3 | pass | design | none |',
      '| Regression / Known Risks | Checkpoint 5 | pass | risks | none |',
      '| i18n | Checkpoint 16 | fail | strings | add locale case |',
    ].join('\n')
    expect(validateFoundationalCoverage(notes).failures).toContain(
      'Foundational section i18n is not terminal-ready (status: fail).',
    )
    expect(validateFoundationalCoverage(notes, { historicalStatuses: true })).toEqual({
      ok: true,
      failures: [],
      warnings: ['Historical Phase 5a checklist status retained for i18n: fail.'],
    })
  })

  it('routes immutable reviewer evidence separately from draft-fixable foundation failures', () => {
    expect(ownerForRequiredAnalogGates({
      ok: false,
      failures: ['Required analog gate remains unresolved: ANALOG-1'],
    })).toBe('operator')
    expect(ownerForRequiredAnalogGates({
      ok: false,
      failures: ['Required analog gate is absent from the accepted Phase 5a draft: ANALOG-1'],
    })).toBe('phase5a-refactor')
    expect(ownerForCoveragePreservation({
      ok: false,
      failures: ['Coverage Preservation Audit column header missing or unrecognized'],
    })).toBe('phase5a-reviewer')
    expect(ownerForCoveragePreservation({
      ok: false,
      failures: ['Coverage Preservation Audit row claims preserved but the rewritten draft does not preserve the scenario: Core > integration'],
    })).toBe('phase5a-refactor')
  })

  it('halts a Phase 5b boundary when the accepted draft or ledger is stale', () => {
    const input = validInput()
    const certificate = buildFoundationalReadinessCertificate(
      input,
      evaluateFoundationalReadiness(input),
    )
    const result = validateFoundationalReadinessCertificate(certificate, {
      ...input,
      draftContent: 'mutated after certification\n',
    })

    expect(result.ok).toBe(false)
    expect(result.failures).toContain('Certified Phase 5a draft digest does not match the current Phase 5b input.')
  })

  it('rejects evidence drift, duplicate rows, and pass rows carrying failures', () => {
    const input = validInput()
    const certificate = buildFoundationalReadinessCertificate(input, evaluateFoundationalReadiness(input))
    const drift = validateFoundationalReadinessCertificate(certificate, {
      ...input,
      evidenceInputs: input.evidenceInputs.map((row) => row.role === 'review_notes'
        ? { ...row, content: 'mutated notes' }
        : row),
    })
    expect(drift.failures).toContain('Certified foundational evidence digest does not match for role: review_notes.')

    const invalid = structuredClone(certificate)
    invalid.checks.push(structuredClone(invalid.checks[0]))
    invalid.checks[1].failures.push('contradiction')
    const result = validateFoundationalReadinessCertificate(invalid, input)
    expect(result.failures).toContain('Foundational readiness certificate has no valid terminal row for source_ledger_accounting.')
    expect(result.failures).toContain('Foundational readiness certificate has no valid terminal row for contradiction_adjudication.')
  })

  it('persists the accepted certificate and fails closed before Phase 5b dispatch on drift', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'qpo-foundation-'))
    const featureId = 'FEAT-1'
    const draftPath = join(runDir, 'drafts', 'qa_plan_phase5a_r2.md')
    const ledgerPath = join(runDir, 'context', `coverage_ledger_${featureId}.json`)
    try {
      mkdirSync(join(runDir, 'drafts'), { recursive: true })
      mkdirSync(join(runDir, 'context'), { recursive: true })
      writeFileSync(draftPath, 'accepted phase5a draft\n')
      writeFileSync(ledgerPath, '{"candidates":[]}\n')
      const evidenceInputs = validInput().evidenceInputs.map((row, index) => row.kind === 'context_inventory'
        ? row
        : { ...row, path: join(runDir, `evidence-${index}.txt`) })
      evidenceInputs.filter((row) => row.kind === 'file').forEach((row) => writeFileSync(row.path, row.content))
      const input = validInput({
        featureId,
        draftPath,
        draftContent: 'accepted phase5a draft\n',
        ledgerPath,
        ledgerContent: '{"candidates":[]}\n', evidenceInputs,
      })
      await writeFoundationalReadinessCertificate({
        runDir,
        input,
        readiness: evaluateFoundationalReadiness(input),
      })

      await expect(assertPhase5FoundationReady({ featureId, runDir, draftPath })).resolves.toMatchObject({
        status: 'ready',
      })
      writeFileSync(draftPath, 'drifted phase5a draft\n')
      await expect(assertPhase5FoundationReady({ featureId, runDir, draftPath })).rejects.toThrow(
        /HALT_PHASE5_FOUNDATION_DRIFT.*draft digest/s,
      )
      writeFileSync(draftPath, 'accepted phase5a draft\n')
      rmSync(evidenceInputs.find((row) => row.role === 'review_notes').path)
      await expect(assertPhase5FoundationReady({ featureId, runDir, draftPath })).rejects.toThrow(
        /HALT_PHASE5_FOUNDATION_DRIFT.*review_notes/s,
      )
      writeFileSync(join(runDir, 'context', `foundational_readiness_${featureId}.json`), '{broken')
      await expect(assertPhase5FoundationReady({ featureId, runDir, draftPath })).rejects.toThrow(
        /HALT_PHASE5_FOUNDATION_DRIFT.*missing or invalid/s,
      )
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})
