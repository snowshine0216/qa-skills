// @vitest-environment jsdom
// The per-run cost panel's session part (SPEC-verify-areview-cost §3 rule 3, rule 4): per function,
// the other functions' part is its own line so the session adds up; an unpriced model leaves the
// total unknown and named, never a mismatch; a session counted whole says why.
import { afterEach, describe, expect, it } from 'vitest'
import { runCostPanel } from '../../../ui/js/render/runCostPanel.js'

const run = {
  runtime: 'claude', runDir: 'defect-verify/BCIN-1/r1', runKey: 'defect-verify/BCIN-1/r1', key: 'BCIN-1', sessionId: 's1', skill: 'defect-verify',
  startedAt: '2026-11-21T01:00:00Z', stepsFrom: 'trace', reason: null, sharedWith: [], steps: [],
  totals: { wallMs: 1000, gateWaitMs: 0, tokens: 1000, usd: 2, usdSource: 'priced', unpricedModels: [] },
}
const session = (patch = {}) => ({
  runtime: 'claude', sessionId: 's1', runs: 2, notRecordedRuns: 0, total: 8, usdSource: 'priced', reportedUsd: null, unpricedModels: [],
  runsSum: 2, shared: 1, restOfSession: 1, notRecorded: 0, otherFunctions: 4, wholeSessionUnsplit: false, reconciles: true, unreconciled: false, rateAsOf: '2026-08-26', ...patch,
})
const recon = (s) => {
  document.body.innerHTML = runCostPanel(run, s, '2026-08-26')
  return document.querySelector('.run-cost-recon').textContent.replace(/\s+/g, ' ')
}

describe('runCostPanel: session reconciliation per function', () => {
  afterEach(() => { document.body.innerHTML = '' })

  it('the other functions\' part is its own line, so this function\'s parts add up to the session total', () => {
    const text = recon(session())
    expect(text).toContain('Other functions (their runs and usage shared with them): $4.00')
    expect(text).toContain('Session total (priced): $8.00')
    expect(text).toContain('adds up')
  })
  it('a session wholly this function\'s has no other functions line', () => {
    expect(recon(session({ otherFunctions: 0, total: 4 }))).not.toContain('Other functions')
  })
  it('an unpriced model: the total is unknown with the model named, not "does not add up"', () => {
    const text = recon(session({ total: null, usdSource: null, unpricedModels: ['x-model'], restOfSession: null, reconciles: null }))
    expect(text).toContain('Session total: unknown')
    expect(text).toContain('no price for x-model')
    expect(text).not.toContain('does not add up')
  })
  it('a session whose run split did not reconcile says it is counted whole in the Spend', () => {
    expect(recon(session({ unreconciled: true, reconciles: false }))).toContain('counted as a whole session in the Spend')
  })
})
