import { describe, expect, it } from 'vitest'
import { directFixes, normalizePr } from '../../../lib/collector/settle/fixDirect.mjs'

const source = { kind: 'fixjobs-run', ref: 'qa-wdio-fix-jobs/run-1/context/task.json', hash: null, readAt: '2026-11-14T00:00:00Z' }
const jobs = (tc, date, facts = {}) => ({
  id: `fix:fixjobs:${tc}:${date}`, lane: 'fix', date, project: null, view: null, job: 'JOB_A', model: 'gpt-x', source,
  facts: { origin: 'fixjobs', tc, job: 'JOB_A', step: 'planned', approved: true, pr: '#1', prs: ['25184'], risky: [], disposition: null, fixBotSignal: false, attempts: [date], outcome: 'open', ...facts },
})

describe('directFixes: every qa-wdio-fix-jobs task is a direct fix (the Grok Fix Bot is retired, SPEC-verify-areview-cost D6)', () => {
  it('a task becomes a direct fix row with normalized PRs, step and its own ref', () => {
    const [row] = directFixes([jobs('TC1', '2026-11-02')])
    expect(row).toMatchObject({ id: 'fix:direct:TC1:2026-11-02', job: 'JOB_A', model: 'gpt-x' })
    expect(row.facts).toMatchObject({
      origin: 'direct', step: 'plan', pr: 'mstr-kiai/web-dossier#1',
      prs: ['mstr-kiai/web-dossier#1', 'mstr-kiai/web-dossier#25184'], fixJobsRefs: [source.ref],
    })
  })

  it('a Fix Bot signal no longer makes a task Grok', () => {
    expect(directFixes([jobs('TC2', '2026-10-20', { fixBotSignal: true })]).map((r) => [r.id, r.facts.origin])).toEqual([['fix:direct:TC2:2026-10-20', 'direct']])
  })

  it('leaves other rows untouched and never mutates its input', () => {
    const other = { id: 'defect:BCIN-1', lane: 'defect', date: '2026-10-01', facts: {} }
    const input = [other, jobs('TC3', '2026-10-20')]
    const frozen = structuredClone(input)
    expect(directFixes(input)[0]).toBe(other)
    expect(input).toEqual(frozen)
  })
})

describe('normalizePr', () => {
  it.each([['#25184', 'mstr-kiai/web-dossier#25184'], [25184, 'mstr-kiai/web-dossier#25184'], ['o/r#7', 'o/r#7'], ['', null], [null, null], ['nope', null]])('%s → %s', (input, expected) => {
    expect(normalizePr(input)).toBe(expected)
  })
})
