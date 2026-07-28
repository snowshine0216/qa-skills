import { describe, expect, it, beforeEach, afterEach } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { applyRiskDeferral, parseDeferRiskArgs } from '../../lib/risk/deferRisk.mjs'

const FID = 'BCIN-8194'
let runDir

const LEDGER = {
  risk_vectors: [
    { id: 'risk_63e43d4e', display_id: 'RISK-20', priority: 'P2', coordinates: ['Workstation-Subscription/authoring'] },
    { id: 'risk_97326b8e', display_id: 'RISK-1', priority: 'P0', coordinates: ['IServer-Delivery'] },
  ],
}

beforeEach(() => {
  runDir = mkdtempSync(join(tmpdir(), 'defer-risk-'))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'context', `coverage_ledger_${FID}.json`), JSON.stringify(LEDGER, null, 2))
})
afterEach(() => rmSync(runDir, { recursive: true, force: true }))

const ledger = () => JSON.parse(readFileSync(join(runDir, 'context', `coverage_ledger_${FID}.json`), 'utf8'))

const VALID = {
  riskId: 'RISK-20',
  reason: 'Workstation authoring parity is unconfirmed for this release',
  approvedBy: 'Jane Tester',
  approvalRole: 'QA Lead',
  estimatedCost: '2 scenarios',
}

describe('parseDeferRiskArgs', () => {
  it('accepts a complete declaration', () => {
    const parsed = parseDeferRiskArgs(['--defer-risk', 'RISK-20', '--reason', 'why', '--approved-by', 'Jane', '--approval-role', 'QA Lead'])
    expect(parsed).toMatchObject({ riskId: 'RISK-20', reason: 'why', approvedBy: 'Jane', approvalRole: 'QA Lead' })
  })

  // The signature IS the feature. A deferral without one is silent trimming with
  // extra steps, which is precisely what plan-constraints.md forbids.
  it.each([
    ['--reason', ['--defer-risk', 'RISK-20', '--approved-by', 'Jane', '--approval-role', 'QA Lead']],
    ['--approved-by', ['--defer-risk', 'RISK-20', '--reason', 'why', '--approval-role', 'QA Lead']],
    ['--approval-role', ['--defer-risk', 'RISK-20', '--reason', 'why', '--approved-by', 'Jane']],
  ])('refuses a declaration missing %s', (missing, argv) => {
    expect(parseDeferRiskArgs(argv).error).toContain(missing)
  })

  it('defaults the estimated cost rather than demanding a guess', () => {
    const parsed = parseDeferRiskArgs(['--defer-risk', 'RISK-20', '--reason', 'w', '--approved-by', 'J', '--approval-role', 'QA'])
    expect(parsed.estimatedCost).toBeTruthy()
  })

  it('returns null when --defer-risk is absent, so the normal pipeline runs', () => {
    expect(parseDeferRiskArgs(['BCIN-8194', '--resume'])).toBeNull()
  })
})

describe('applyRiskDeferral', () => {
  it('writes a complete deferred_coverage entry carrying the signature', async () => {
    await applyRiskDeferral({ featureId: FID, runDir, ...VALID, nowIso: '2026-07-28T00:00:00.000Z' })

    const [entry] = ledger().deferred_coverage
    expect(entry).toMatchObject({
      risk_id: 'risk_63e43d4e',
      reason: VALID.reason,
      approved_by: 'Jane Tester',
      approval_role: 'QA Lead',
      estimated_cost: '2 scenarios',
    })
  })

  it('accepts the semantic id as well as the display id', async () => {
    await applyRiskDeferral({ featureId: FID, runDir, ...VALID, riskId: 'risk_63e43d4e', nowIso: 'T' })
    expect(ledger().deferred_coverage[0].risk_id).toBe('risk_63e43d4e')
  })

  // P0/P1 direct coverage is mandatory. Letting the CLI defer one would turn the
  // escape hatch into a way around the rule it exists to respect.
  it('refuses to defer a P0 risk', async () => {
    await expect(applyRiskDeferral({ featureId: FID, runDir, ...VALID, riskId: 'RISK-1', nowIso: 'T' }))
      .rejects.toThrow(/P0.*mandatory|mandatory.*P0/s)
    expect(ledger().deferred_coverage).toBeUndefined()
  })

  it('refuses a risk id that does not resolve, naming what it looked for', async () => {
    await expect(applyRiskDeferral({ featureId: FID, runDir, ...VALID, riskId: 'RISK-999', nowIso: 'T' }))
      .rejects.toThrow(/RISK-999/)
  })

  it('refuses when the ledger has no risk vectors to defer against', async () => {
    writeFileSync(join(runDir, 'context', `coverage_ledger_${FID}.json`), JSON.stringify({}))
    await expect(applyRiskDeferral({ featureId: FID, runDir, ...VALID, nowIso: 'T' }))
      .rejects.toThrow(/no risk_vectors/)
  })

  it('is idempotent — re-deferring the same risk replaces rather than duplicates', async () => {
    await applyRiskDeferral({ featureId: FID, runDir, ...VALID, nowIso: 'T1' })
    await applyRiskDeferral({ featureId: FID, runDir, ...VALID, reason: 'revised reason', nowIso: 'T2' })

    expect(ledger().deferred_coverage).toHaveLength(1)
    expect(ledger().deferred_coverage[0].reason).toBe('revised reason')
  })

  it('preserves every other ledger field', async () => {
    await applyRiskDeferral({ featureId: FID, runDir, ...VALID, nowIso: 'T' })
    expect(ledger().risk_vectors).toHaveLength(2)
  })
})
