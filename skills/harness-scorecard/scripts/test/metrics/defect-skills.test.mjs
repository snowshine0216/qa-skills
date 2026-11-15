import { describe, expect, it } from 'vitest'
import { DEFECT_METRICS } from '../../lib/metrics/defect.mjs'
import { SKILL_METRICS } from '../../lib/metrics/skills.mjs'
import { allSources, defect } from './fixtures.mjs'

const ALL = allSources('jira', 'github', 'qa-test-plan', 'qa-test-run', 'qa-wdio-author')
const ctx = { sources: ALL, asOf: '2026-11-14' }
const source = { kind: 'test', ref: 'test', hash: null, readAt: '2026-11-14T00:00:00Z' }
const row = (lane, id, facts, date = '2026-10-01') =>
  ({ id: `${lane}:${id}`, lane, date, project: 'BCIN', view: null, job: null, model: null, source, facts, corrections: [], verdictOverride: null })

describe('defect.*', () => {
  const rows = [
    defect('BCIN-1', { resolution: 'Done', mergedPrs: 1 }),
    defect('BCIN-2', { resolution: 'Done', labels: ['ai-discovered', 'ai-filed'] }),    // both labels, unconfirmed
    defect('BCIN-3', { resolution: 'Duplicate', labels: ['ai-filed'] }),
    defect('BCIN-4', { resolution: null }),
    defect('BCIN-5', { resolution: 'Done', mergedPrs: 1, labels: ['ai-assisted'] }),     // not an AI claim
  ]
  it('defect.precision over ai-discovered ∪ ai-filed, counted once; unconfirmed and unresolved are pending', () => {
    expect(DEFECT_METRICS['defect.precision'](rows, ctx)).toMatchObject({ k: 1, n: 2, pending: 2 })
  })
  it('defect.count counts AI-claimed defects straight from the labels', () => {
    expect(DEFECT_METRICS['defect.count'](rows, ctx)).toMatchObject({ state: 'ok', count: 4 })
  })
  it('defect.recall is later-stage', () => {
    expect(DEFECT_METRICS['defect.recall'](rows, ctx)).toMatchObject({ state: 'later-stage', reason: 'STAGE_3' })
  })
})

describe('defect.discovery-coverage (owner 2026-11-14)', () => {
  it('of defects on features you QA-own, how many AI discovered; others are missing coverage', () => {
    const rows = [
      defect('BCIN-11', { onOwnedFeature: true, aiClaimed: true, labels: ['ai-discovered'] }),
      defect('BCIN-12', { onOwnedFeature: true, aiClaimed: false, labels: [] }),
      defect('BCIN-13', { onOwnedFeature: true, aiClaimed: false, labels: ['customer'] }),
      defect('BCIN-14', { onOwnedFeature: false, aiClaimed: true, labels: ['ai-filed'] }),
      defect('BCIN-15', { labels: ['ai-discovered'] }),
    ]
    expect(DEFECT_METRICS['defect.discovery-coverage'](rows, ctx)).toMatchObject({ state: 'ok', k: 1, n: 3 })
  })
  it('Duplicates are left out; a defect without an AI label counts as human-filed (owner 2026-11-15)', () => {
    const rows = [
      defect('BCIN-31', { onOwnedFeature: true, aiClaimed: false, labels: [], resolution: 'Duplicate' }),
      defect('BCIN-32', { onOwnedFeature: true, aiClaimed: true, labels: ['ai-discovered'] }),
      defect('BCIN-33', { onOwnedFeature: true, aiClaimed: false, labels: ['ai-fix-confirmation'] }),
    ]
    expect(DEFECT_METRICS['defect.discovery-coverage'](rows, ctx)).toMatchObject({ k: 1, n: 2 })
  })
  it('a label decides AI discovery even when aiClaimed is missing', () => {
    const rows = [defect('BCIN-21', { onOwnedFeature: true, labels: ['ai-filed'] })]
    expect(DEFECT_METRICS['defect.discovery-coverage'](rows, ctx)).toMatchObject({ k: 1, n: 1 })
  })
  it('no defects on owned features is unavailable, never 0%', () => {
    expect(DEFECT_METRICS['defect.discovery-coverage']([], ctx)).toMatchObject({ state: 'unavailable', value: null })
  })
})

describe('verify.*', () => {
  const rows = [
    row('verify', 'BCIN-1', { label: 'pass', eligible: true, reopened: false }, '2026-10-01'),
    row('verify', 'BCIN-2', { label: 'pass', eligible: true, reopened: true }, '2026-10-02'),
    row('verify', 'BCIN-3', { label: 'pass', eligible: true, reopened: false }, '2026-11-10'),  // < 30 days old
    row('verify', 'BCIN-4', { label: 'block', eligible: true, reopened: null }, '2026-10-05'),
    row('verify', 'BCIN-5', { label: null, eligible: true, reopened: null }, '2026-10-06'),
  ]
  it('verify.decided = pass ÷ (pass + block)', () => {
    expect(SKILL_METRICS['verify.decided'](rows, ctx)).toMatchObject({ k: 3, n: 4 })
  })
  it('verify.precision = passes not reopened ÷ passes ≥ 30 days old; younger ones pending', () => {
    expect(SKILL_METRICS['verify.precision'](rows, ctx)).toMatchObject({ k: 1, n: 2, pending: 1 })
  })
  it('verify.coverage = eligible defects carrying a verify label ÷ eligible defects', () => {
    expect(SKILL_METRICS['verify.coverage'](rows, ctx)).toMatchObject({ k: 4, n: 5 })
  })
})

describe('plan.*', () => {
  const rows = [
    row('plan-scenario', 'F1', { kind: 'plan', feature: 'F1', status: 'approved' }),
    row('plan-scenario', 'F2', { kind: 'plan', feature: 'F2', status: 'active' }),
    row('plan-scenario', 'F3', { kind: 'plan', feature: 'F3', status: 'abandoned' }),
    row('plan-scenario', 'F1:T01', { kind: 'scenario', feature: 'F1', planApproved: true, inDraft: true, inApproved: true }),   // generated
    row('plan-scenario', 'F1:T02', { kind: 'scenario', feature: 'F1', planApproved: true, inDraft: true, inApproved: false }),  // noise
    row('plan-scenario', 'F1:T03', { kind: 'scenario', feature: 'F1', planApproved: true, inDraft: false, inApproved: true }),  // missing
    row('plan-scenario', 'F2:T01', { kind: 'scenario', feature: 'F2', planApproved: false, inDraft: true, inApproved: null }),  // not approved yet
  ]
  it('plan.approved: approved true, abandoned false, active pending', () => {
    expect(SKILL_METRICS['plan.approved'](rows, ctx)).toMatchObject({ k: 1, n: 2, pending: 1 })
  })
  it('plan.coverage.precision = generated ÷ (generated + noise); unapproved plans pending', () => {
    expect(SKILL_METRICS['plan.coverage.precision'](rows, ctx)).toMatchObject({ k: 1, n: 2, pending: 1 })
  })
  it('plan.coverage.recall = generated ÷ (generated + missing)', () => {
    expect(SKILL_METRICS['plan.coverage.recall'](rows, ctx)).toMatchObject({ k: 1, n: 2 })
  })
})

describe('run.detection.*', () => {
  const rows = [
    row('run-finding', 'R1:a', { kind: 'finding', verdict: 'real' }),
    row('run-finding', 'R1:b', { kind: 'finding', verdict: 'duplicate' }),
    row('run-finding', 'R1:c', { kind: 'finding', verdict: 'false-alarm' }),
    row('run-finding', 'R1:d', { kind: 'finding', verdict: null }),
    row('run-finding', 'R1:x', { kind: 'expected-defect', outcome: 'found' }),
    row('run-finding', 'R1:y', { kind: 'expected-defect', outcome: 'missed' }),
    row('run-finding', 'R1:z', { kind: 'expected-defect', outcome: 'misclassified' }),
    row('run-finding', 'R1:w', { kind: 'expected-defect', outcome: null }),
  ]
  it('precision = real or duplicate ÷ findings with a verdict', () => {
    expect(SKILL_METRICS['run.detection.precision'](rows, ctx)).toMatchObject({ k: 2, n: 3, pending: 1 })
  })
  it('observed recall = found ÷ expected defects; missed and misclassified are misses', () => {
    expect(SKILL_METRICS['run.detection.recall-observed'](rows, ctx)).toMatchObject({ k: 1, n: 3, pending: 1 })
  })
})

describe('author.* and escape.rate', () => {
  it('author.merged / first-ci-green / contract-coverage', () => {
    const rows = [
      row('author-pr', '1', { merged: true, firstCiGreen: true, contract: [{ tc: 'T1', covered: true }, { tc: 'T2', covered: false }] }),
      row('author-pr', '2', { merged: true, firstCiGreen: false, contract: null }),
      row('author-pr', '3', { merged: false, firstCiGreen: null, contract: null }),
      row('author-pr', '4', { merged: null, firstCiGreen: null, contract: null }),
    ]
    expect(SKILL_METRICS['author.merged'](rows, ctx)).toMatchObject({ k: 2, n: 3, pending: 1 })
    expect(SKILL_METRICS['author.first-ci-green'](rows, ctx)).toMatchObject({ k: 1, n: 2 })
    expect(SKILL_METRICS['author.contract-coverage'](rows, ctx)).toMatchObject({ k: 1, n: 2 })
  })
  it('escape.rate = customer escapes ÷ defects on AI-QA features (lower is better)', () => {
    const rows = [row('escape', 'a', { escape: true }), row('escape', 'b', { escape: false }), row('escape', 'c', { escape: false })]
    expect(SKILL_METRICS['escape.rate'](rows, ctx)).toMatchObject({ k: 1, n: 3 })
  })
})
