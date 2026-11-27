// @vitest-environment jsdom
// The per-run cost panel (SPEC-records-only T38, T41): Cost by step reads records, so a run has no session to
// reconcile; the panel shows its steps and names the record its cost comes from.
import { afterEach, describe, expect, it } from 'vitest'
import { runCostPanel } from '../../../ui/js/render/runCostPanel.js'

const run = {
  runtime: 'claude', runDir: 'defect-verify/BCIN-1/r1', runKey: 'defect-verify/BCIN-1/r1', key: 'BCIN-1', sessionId: 's1', skill: 'defect-verify',
  startedAt: '2026-11-21T01:00:00Z', stepsFrom: 'trace', reason: null, sharedWith: [], steps: [],
  totals: { wallMs: 1000, gateWaitMs: 0, tokens: 1000, usd: 2, usdSource: 'priced', unpricedModels: [] },
}

describe('runCostPanel: a run with no session (records only)', () => {
  afterEach(() => { document.body.innerHTML = '' })
  const textOf = (r) => {
    document.body.innerHTML = runCostPanel(r, null)
    return document.body.textContent.replace(/\s+/g, ' ')
  }
  const RECORD = 'defect-verify/BCIN-1/r1/metrics/defect_verification_BCIN-1.json'

  it('says the cost is the run\'s task-metric record, with its path; never that the session is not in this span', () => {
    const text = textOf({ ...run, record: RECORD })
    expect(text).toContain(`Cost from this run's task-metric record ${RECORD}`)
    expect(text).not.toContain('not in this span')
    expect(document.querySelector('.run-cost-recon')).toBeNull()
  })
  it('a record with no steps says so, and never that a session cost is shared', () => {
    const text = textOf({ ...run, record: RECORD, stepsFrom: 'none', reason: 'STEPS_NOT_RECORDED' })
    expect(text).toContain('Steps not recorded')
    expect(text).toContain('Its cost is the record\'s total.')
    expect(text).not.toContain('shared by')
  })
})
