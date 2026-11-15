import { describe, expect, it } from 'vitest'
import { joinFixJobs } from '../../../lib/collector/settle/fixJoin.mjs'

const source = { kind: 'test', ref: 't', hash: null, readAt: '2026-11-14T00:00:00Z' }
const grok = (tc, date, facts = {}) => ({
  id: `fix:grok:${tc}:${date}`, lane: 'fix', date, project: null, view: null, job: null, model: null, source,
  facts: { origin: 'grok', tc, step: 'handed', approved: null, pr: null, bounced: false, bouncedAt: null, outcome: 'open', risky: [], ...facts },
})
const jobs = (tc, date, facts = {}) => ({
  id: `fix:fixjobs:${tc}:${date}`, lane: 'fix', date, project: null, view: null, job: 'JOB_A', model: 'gpt-x', source: { ...source, kind: 'fixjobs-run' },
  facts: { origin: 'fixjobs', tc, job: 'JOB_A', step: 'pr', approved: true, pr: 'mstr-kiai/web-dossier#1', prs: ['mstr-kiai/web-dossier#1'], risky: [{ flag: 'timeout_increased', approved: true }], disposition: 'candidate-produced', fixBotSignal: false, attempts: [date], outcome: 'open', ...facts },
})
const ids = (rows) => rows.map((r) => [r.id, r.facts.origin])

describe('joinFixJobs: a fix-jobs task is the Fix Bot\'s or a direct call, never both', () => {
  it('an explicit Fix Bot signal enriches the Grok episode of the same TC', () => {
    const out = joinFixJobs([grok('TC1', '2026-10-20'), jobs('TC1', '2026-11-20', { fixBotSignal: true })])
    expect(ids(out)).toEqual([['fix:grok:TC1:2026-10-20', 'grok']])
    expect(out[0].facts).toMatchObject({ pr: 'mstr-kiai/web-dossier#1', approved: true, step: 'pr', risky: [{ flag: 'timeout_increased', approved: true }] })
  })

  it('without a signal, the same TC within 14 days of a Grok episode is the Fix Bot\'s', () => {
    const out = joinFixJobs([grok('TC1', '2026-10-20'), jobs('TC1', '2026-11-02')])
    expect(ids(out)).toEqual([['fix:grok:TC1:2026-10-20', 'grok']])
  })

  it('more than 14 days from any Grok episode and no signal: a direct call', () => {
    const out = joinFixJobs([grok('TC1', '2026-10-01'), jobs('TC1', '2026-10-20')])
    expect(ids(out)).toEqual([['fix:direct:TC1:2026-10-20', 'direct'], ['fix:grok:TC1:2026-10-01', 'grok']])
    expect(out[0]).toMatchObject({ job: 'JOB_A', model: 'gpt-x', facts: { pr: 'mstr-kiai/web-dossier#1' } })
  })

  it('a Fix Bot signal with no Grok episode becomes a Grok fix row', () => {
    expect(ids(joinFixJobs([jobs('TC2', '2026-10-20', { fixBotSignal: true })]))).toEqual([['fix:grok:TC2:2026-10-20', 'grok']])
  })

  it('keeps the existing Grok PR and the furthest step; unions risky flags and PRs', () => {
    const out = joinFixJobs([
      grok('TC1', '2026-10-20', { pr: 'mstr-kiai/web-dossier#9', step: 'implemented', risky: [{ flag: 'retry_added', approved: null }] }),
      jobs('TC1', '2026-10-21', { step: 'planned', fixBotSignal: true }),
    ])
    expect(out[0].facts).toMatchObject({ pr: 'mstr-kiai/web-dossier#9', step: 'implemented', prs: ['mstr-kiai/web-dossier#1', 'mstr-kiai/web-dossier#9'] })
    expect(out[0].facts.risky.map((r) => r.flag)).toEqual(['retry_added', 'timeout_increased'])
  })

  it('leaves other rows untouched and never mutates its input', () => {
    const other = { id: 'defect:BCIN-1', lane: 'defect', date: '2026-10-01', facts: {} }
    const input = [other, jobs('TC3', '2026-10-20')]
    const frozen = structuredClone(input)
    expect(joinFixJobs(input)[0]).toBe(other)
    expect(input).toEqual(frozen)
  })
})
