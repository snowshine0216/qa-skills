import { describe, expect, it } from 'vitest'
import { linkRecurrences, normalizeTitle } from '../../../lib/collector/settle/recurrence.mjs'
import { settle } from '../../../lib/collector/settle/index.mjs'

const source = { kind: 'qa-test-run', ref: 't', hash: null, readAt: '2026-11-19T00:00:00Z' }
const finding = (feature, run, issueId, date, facts = {}) => ({
  id: `run-finding:${feature}:${run}:${issueId}`, lane: 'run-finding', date, project: 'BCIN', view: null, job: null, model: null, source,
  facts: { kind: 'finding', feature, run, issueId, title: null, jiraKey: null, jiraKeySource: null, verdict: null, ...facts },
})
const TITLE = '[Library Report Editor] "Remove All" in report mode leaves the Page-by chip on screen'

describe('normalizeTitle', () => {
  it('ignores case, spacing and surrounding blanks', () => {
    expect(normalizeTitle('  [Area]  Remove   ALL ')).toBe('[area] remove all')
    expect(normalizeTitle(null)).toBe('')
  })
})

describe('linkRecurrences (SPEC-no-silent-pending §4.3)', () => {
  const run1 = finding('BCIN-6386', '20261117-1439', 'I-01', '2026-11-17', { title: TITLE, jiraKey: 'BCIN-10866', jiraKeySource: 'filing-table' })
  const run2 = finding('BCIN-6386', '20261118-0952', 'I-01', '2026-11-18', { title: `${TITLE.toUpperCase()} ` })

  it('gives a key-less re-reported issue the key of the same issue in an earlier run of the feature', () => {
    const out = linkRecurrences([run1, run2])
    expect(out[1].facts).toMatchObject({ jiraKey: 'BCIN-10866', jiraKeySource: 'earlier-run', recurrenceOf: { run: '20261117-1439', issueId: 'I-01' } })
    expect(out[0]).toBe(run1)
  })

  it('does not mutate its input', () => {
    linkRecurrences([run1, run2])
    expect(run2.facts.jiraKey).toBeNull()
  })

  it('takes the latest earlier run when several earlier runs filed the same title', () => {
    const run0 = finding('BCIN-6386', '20261110-0900', 'I-04', '2026-11-10', { title: TITLE, jiraKey: 'BCIN-1', jiraKeySource: 'issue-file' })
    expect(linkRecurrences([run0, run1, run2])[2].facts.jiraKey).toBe('BCIN-10866')
  })

  it.each([
    ['a later run', [finding('BCIN-6386', '20261119-0900', 'I-01', '2026-11-19', { title: TITLE, jiraKey: 'BCIN-9', jiraKeySource: 'issue-file' }), run2]],
    ['another feature', [finding('BCIN-1', '20261117-1439', 'I-01', '2026-11-17', { title: TITLE, jiraKey: 'BCIN-9', jiraKeySource: 'issue-file' }), run2]],
    ['a different title', [finding('BCIN-6386', '20261117-1439', 'I-01', '2026-11-17', { title: 'Other', jiraKey: 'BCIN-9', jiraKeySource: 'issue-file' }), run2]],
    ['the same run', [finding('BCIN-6386', '20261118-0952', 'I-02', '2026-11-18', { title: TITLE, jiraKey: 'BCIN-9', jiraKeySource: 'issue-file' }), run2]],
  ])('never links to %s', (_, rows) => {
    expect(linkRecurrences(rows).at(-1).facts.jiraKey).toBeNull()
  })

  it('keeps a key the run gave and ignores issues with no title', () => {
    const keyed = finding('BCIN-6386', '20261118-0952', 'I-02', '2026-11-18', { title: TITLE, jiraKey: 'BCIN-7', jiraKeySource: 'issue-file' })
    const untitled = finding('BCIN-6386', '20261118-0952', 'DC-1', '2026-11-18')
    const out = linkRecurrences([run1, keyed, untitled])
    expect(out[1]).toBe(keyed)
    expect(out[2]).toBe(untitled)
  })

  it('never overrides a filing decision the run wrote (owner decides, false alarm)', () => {
    const decided = (issueId, filing) => finding('BCIN-6386', '20261118-0952', issueId, '2026-11-18', { title: TITLE, filing })
    const out = linkRecurrences([run1, decided('I-02', { state: 'owner-decides', text: 'is this BCIN-10866?' }), decided('I-03', { state: 'false-alarm', text: 'x' })])
    expect(out[1].facts.jiraKey).toBeNull()
    expect(out[2].facts.jiraKey).toBeNull()
  })

  it('an earlier issue keyed only by an owner answer is no source: answers apply on read, after settle', () => {
    const ownerKeyedLater = { ...run1, facts: { ...run1.facts, jiraKey: null, jiraKeySource: null } }
    expect(linkRecurrences([ownerKeyedLater, run2])[1].facts.jiraKey).toBeNull()
  })

  it('runs inside settle', () => {
    const out = settle({ rows: [run1, run2], asOf: '2026-11-20' })
    expect(out.find((r) => r.id === run2.id).facts.jiraKeySource).toBe('earlier-run')
  })
})
