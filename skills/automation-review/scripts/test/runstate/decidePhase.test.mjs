import { describe, it, expect } from 'vitest'
import { applyDecisions, jobStatesOf, rulesRecord } from '../../lib/runstate/decidePhase.mjs'
import { syntheticCases } from '../render/fixtures/synthetic.mjs'
import { ruleDecided } from '../render/fixtures/ruleDecided.mjs'

describe('jobStatesOf', () => {
  it('maps view jobs to their snapshot state (first view wins) and children to their build result', () => {
    const snapshots = [{ job: 'A', state: 'not-built' }, { job: 'B', state: 'failed' }, { job: 'A', state: 'passed' }]
    const childBuilds = [{ job: 'C', build: { result: 'UNSTABLE' } }, { job: 'B', build: { result: 'SUCCESS' } }, { job: 'D', build: {} }]
    expect(jobStatesOf(snapshots, childBuilds)).toEqual({ A: 'not-built', B: 'failed', C: 'unstable', D: 'failed' })
  })
})

describe('applyDecisions', () => {
  const [parent, tc] = syntheticCases()
  const asDecided = (kase, opts) => {
    const d = ruleDecided(kase, opts)
    return { caseId: kase.caseId, decision: d.decision, prose: d.prose }
  }

  it('sets decision and prose on the decided cases only, leaving the input untouched', () => {
    const out = applyDecisions([parent, tc], [asDecided(tc)])
    expect(out.errors).toEqual([])
    expect(out.cases[1].decision.decidedBy).toBe('rule:R-ENV-NETWORK')
    expect(out.cases[0].decision).toBeNull()
    expect(tc.decision).toBeNull()
  })

  it('drops a decision the contract rejects and reports it', () => {
    const out = applyDecisions([parent], [asDecided(parent, { cls: 'SCRIPT' })])
    expect(out.cases[0].decision).toBeNull()
    expect(out.errors[0]).toMatch(/rules: decision on .*Parent_MultiJob#job rejected: decision\.class: a job-level case must be NOT ASSESSED or ENV/)
  })
})

describe('rulesRecord', () => {
  it('records the pack, decided rule per case and the pending entries', () => {
    const d = ruleDecided(syntheticCases()[1])
    const record = rulesRecord({ path: 'rules/wdio-jenkins.json', sha: '0a1b2c3d' },
      { decided: [{ caseId: d.caseId, decision: d.decision }], pending: [{ caseId: 'x', prior: 'SCRIPT', rulesFired: ['R-FLAKY'] }], errors: [] })
    expect(record).toEqual({
      apiVersion: 'automation-review/v1', kind: 'RulesResult', pack: { path: 'rules/wdio-jenkins.json', sha: '0a1b2c3d' },
      decided: [{ caseId: d.caseId, rule: 'R-ENV-NETWORK', class: 'ENV' }],
      pending: [{ caseId: 'x', prior: 'SCRIPT', rulesFired: ['R-FLAKY'] }], errors: [],
    })
  })
})
