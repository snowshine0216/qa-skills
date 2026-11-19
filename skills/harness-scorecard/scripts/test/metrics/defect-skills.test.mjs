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
    defect('BCIN-2', { resolution: 'Done', labels: ['ai-discovered', 'ai-filed'] }),    // both labels, real
    defect('BCIN-3', { resolution: 'Duplicate', labels: ['ai-filed'] }),                 // real (SPEC-nft-authentic §4.5)
    defect('BCIN-4', { resolution: null }),                                                // open is real, not pending
    defect('BCIN-5', { resolution: 'Done', mergedPrs: 1, labels: ['ai-assisted'] }),     // not an AI claim
  ]
  it('defect.precision over ai-discovered ∪ ai-filed, counted once; open, Done and Duplicate are real', () => {
    expect(DEFECT_METRICS['defect.precision'](rows, ctx)).toMatchObject({ k: 4, n: 4, pending: 0 })
  })
  it("defect.precision: Won't Fix is a miss; Won't Fix with evidence is pending (review queue)", () => {
    const wontFix = [defect('BCIN-6', { resolution: 'Will Not Fix' }), defect('BCIN-7', { resolution: 'Will Not Fix', mergedPrs: 1 })]
    expect(DEFECT_METRICS['defect.precision']([...rows, ...wontFix], ctx)).toMatchObject({ k: 4, n: 5, pending: 1 })
  })
  it('defect.count counts AI-claimed defects straight from the labels', () => {
    expect(DEFECT_METRICS['defect.count'](rows, ctx)).toMatchObject({ state: 'ok', count: 4 })
  })
  it('defect.recall is removed (SPEC-stage-3 decision 2)', () => {
    expect(Object.keys(DEFECT_METRICS)).not.toContain('defect.recall')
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
    defect('BCIN-11', { escapeFeature: 'BCIN-1140', escapeState: 'ai-found', resolution: 'Done' }),
    defect('BCIN-12', { escapeFeature: 'BCIN-1140', escapeState: 'confirmed', missedAt: 'run' }),
    defect('BCIN-13', { escapeFeature: 'BCIN-1140', escapeState: 'confirmed', missedAt: 'misclassified' }),
    defect('BCIN-14', { escapeFeature: 'BCIN-1140', escapeState: 'ai-found', resolution: "Won't Fix", mergedPrs: 1 }),
  ]
  it('precision = real or duplicate ÷ findings with a verdict', () => {
    expect(SKILL_METRICS['run.detection.precision'](rows, ctx)).toMatchObject({ k: 2, n: 3, pending: 1 })
  })
  it('observed recall = found ÷ (found + missed + misclassified) per (feature, defect) (SPEC-nft-authentic §4.4)', () => {
    expect(SKILL_METRICS['run.detection.recall-observed'](rows, ctx)).toMatchObject({ k: 1, n: 3, pending: 1 })
  })
})

describe('author.* and escape.rate', () => {
  it('author.merged / first-ci-green / contract-coverage', () => {
    const rows = [
      row('author-pr', '1', { pr: 1, merged: true, firstCiGreen: true, contract: [{ tc: 'T1', covered: true }, { tc: 'T2', covered: false }] }),
      row('author-pr', '2', { pr: 2, merged: true, firstCiGreen: false, contract: null }),
      row('author-pr', '3', { pr: 3, merged: false, firstCiGreen: null, contract: null }),
      row('author-pr', '4', { pr: 4, merged: null, firstCiGreen: null, contract: null }),
    ]
    expect(SKILL_METRICS['author.merged'](rows, ctx)).toMatchObject({ k: 2, n: 3, pending: 1 })
    expect(SKILL_METRICS['author.first-ci-green'](rows, ctx)).toMatchObject({ k: 1, n: 2 })
    expect(SKILL_METRICS['author.contract-coverage'](rows, ctx)).toMatchObject({ k: 1, n: 2 })
  })
  it('escape.rate = customer escapes ÷ defects on features qa-test-plan or qa-test-run worked on (lower is better)', () => {
    const rows = [row('escape', 'a', { escape: true, feature: 'BCIN-1140' }), row('escape', 'b', { escape: false, feature: 'BCIN-1140' }), row('escape', 'c', { escape: false, feature: 'BCIN-1140' }),
      row('escape', 'd', { escape: true, feature: 'BCIN-9' }), row('plan-scenario', 'BCIN-1140:plan', { kind: 'plan', key: 'BCIN-1140' })]
    expect(SKILL_METRICS['escape.rate'](rows, ctx)).toMatchObject({ k: 1, n: 3 })
  })
})
