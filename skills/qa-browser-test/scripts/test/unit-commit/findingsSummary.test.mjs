import { describe, it, expect } from 'vitest'
import { buildFindingsSummary, formatFindingsSummary } from '../../lib/unit-commit/findingsSummary.mjs'

describe('structured findings summary', () => {
  it('makes a clean run explicit and reconciled', () => {
    const summary = buildFindingsSummary({
      units: [], consolidatedFindings: [], consolidatedPath: '/run/strategy-test/findings.jsonl',
    })
    expect(summary).toMatchObject({
      total: 0, consolidated_count: 0, attributed_count: 0, reconciliation_status: 'reconciled', units: [],
    })
    expect(formatFindingsSummary(summary)).toContain('0 findings captured')
  })

  it('keeps total, unit attribution, finding type, status, and evidence paths consistent', () => {
    const summary = buildFindingsSummary({
      units: [{
        unit_id: 'scenario-01', unit_type: 'scenario', artifact_path: '/run/scenarios/scenario-01/findings.jsonl',
        findings: [{ type: 'selector', finding: 'Stable subscription row selector' }],
      }],
      consolidatedFindings: [
        { unit_id: 'scenario-01', type: 'selector' },
        { type: 'network', finding: 'untagged' },
      ],
      consolidatedPath: '/run/strategy-test/findings.jsonl',
    })
    expect(summary.total).toBe(2)
    expect(summary.attributed_count).toBe(1)
    expect(summary.reconciliation_status).toBe('unattributed_findings')
    expect(summary.units[0]).toMatchObject({ unit_id: 'scenario-01', count: 1, finding_types: ['selector'] })
    expect(summary.evidence_paths).toEqual([
      '/run/scenarios/scenario-01/findings.jsonl', '/run/strategy-test/findings.jsonl',
    ])
    const markdown = formatFindingsSummary(summary)
    expect(markdown).toContain('Total findings captured (consolidated): 2')
    expect(markdown).toContain('| scenario-01 | scenario | selector | 1 |')
    expect(markdown).toContain('unattributed_findings')
  })

  it('does not reconcile equal counts when unit and consolidated finding identities differ', () => {
    const summary = buildFindingsSummary({
      units: [{
        unit_id: 'scenario-01', unit_type: 'scenario',
        findings: [{ finding_id: 'finding-b', type: 'selector', finding: 'different defect' }],
      }],
      consolidatedFindings: [{ finding_id: 'finding-a', unit_id: 'scenario-01', type: 'network', finding: 'real defect' }],
    })

    expect(summary.reconciliation_status).toBe('identity_mismatch')
    expect(summary.reconciliation_errors).toEqual(expect.arrayContaining([
      expect.stringContaining('finding-a'), expect.stringContaining('finding-b'),
    ]))
  })

  it('does not reconcile a finding moved into another unit container', () => {
    const finding = { finding_id: 'finding-a', unit_id: 'scenario-a', type: 'network', finding: 'real defect' }
    const summary = buildFindingsSummary({
      units: [{ unit_id: 'scenario-b', unit_type: 'scenario', findings: [finding] }],
      consolidatedFindings: [finding],
    })

    expect(summary.reconciliation_status).toBe('identity_mismatch')
    expect(summary.reconciliation_errors.join(' ')).toContain('scenario-b')
  })

  it('matches a committer-stamped unit copy to its otherwise identical unstamped authoritative record', () => {
    const authoritative = { unit_id: 'scenario-01', type: 'selector', finding: 'stable row selector' }
    const summary = buildFindingsSummary({
      units: [{
        unit_id: 'scenario-01', unit_type: 'scenario',
        findings: [{ ...authoritative, finding_id: 'scenario-01:1:0' }],
      }],
      consolidatedFindings: [authoritative],
    })

    expect(summary.reconciliation_status).toBe('reconciled')
    expect(summary.reconciliation_errors).toEqual([])
  })

  it('matches a unit copy to its otherwise identical store-stamped consolidated record', () => {
    const canonical = { unit_id: 'scenario-01', type: 'selector', finding: 'stable row selector' }
    const summary = buildFindingsSummary({
      units: [{
        unit_id: 'scenario-01', unit_type: 'scenario',
        findings: [{ ...canonical, finding_id: 'scenario-01:1:0' }],
      }],
      consolidatedFindings: [{
        ...canonical,
        synced_at: '2026-08-18T13:36:55.000Z',
        promoted_at: '2026-08-18T13:37:01.000Z',
      }],
    })

    expect(summary.reconciliation_status).toBe('reconciled')
    expect(summary.reconciliation_errors).toEqual([])
  })

  it('does not reconcile the same explicit id when the canonical payload differs', () => {
    const summary = buildFindingsSummary({
      units: [{
        unit_id: 'scenario-01', unit_type: 'scenario',
        findings: [{ finding_id: 'finding-1', unit_id: 'scenario-01', type: 'selector', finding: 'unit claim' }],
      }],
      consolidatedFindings: [{
        finding_id: 'finding-1',
        unit_id: 'scenario-01',
        type: 'network',
        finding: 'authoritative claim',
        synced_at: '2026-08-18T13:36:55.000Z',
        promoted_at: '2026-08-18T13:37:01.000Z',
      }],
    })

    expect(summary.reconciliation_status).toBe('identity_mismatch')
  })

  it.each([
    ['malformed', 'authoritative_input_malformed'],
    ['unreadable', 'authoritative_input_unreadable'],
  ])('does not project a %s authoritative input as a clean zero', (inputStatus, reconciliationStatus) => {
    const summary = buildFindingsSummary({
      consolidatedFindings: [],
      consolidatedPath: '/run/strategy-test/findings.jsonl',
      authoritativeInput: {
        status: inputStatus,
        errors: [`${inputStatus}: findings.jsonl could not be trusted`],
      },
    })

    expect(summary).toMatchObject({
      total: 0,
      authoritative_input_status: inputStatus,
      reconciliation_status: reconciliationStatus,
      reconciliation_errors: [`${inputStatus}: findings.jsonl could not be trusted`],
    })
    const markdown = formatFindingsSummary(summary)
    expect(markdown).not.toContain('0 findings captured')
    expect(markdown).toContain('Findings total could not be verified')
    expect(markdown).toContain(reconciliationStatus)
  })
})
