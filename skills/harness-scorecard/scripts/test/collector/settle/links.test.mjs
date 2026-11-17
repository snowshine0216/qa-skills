import { describe, expect, it } from 'vitest'
import { expectedDefects, linkAuthorPrs, linkDefects } from '../../../lib/collector/settle/links.mjs'
import { validateRow } from '../../../lib/ledger/schema.mjs'

const source = { kind: 'test', ref: 't', hash: null, readAt: '2026-11-14T00:00:00Z' }
const base = (lane, id, date, facts, extra = {}) => ({ id: `${lane}:${id}`, lane, date, project: 'BCIN', view: null, job: null, model: null, source, facts, ...extra })
const pr = (repo, n, extra = {}) => ({ repo, number: n, state: 'MERGED', createdAt: '2026-10-05T00:00:00Z', mergedAt: '2026-10-06T00:00:00Z', firstCiGreen: true, keys: [], tcs: [], ...extra })
const prMap = (...prs) => new Map(prs.map((p) => [`${p.repo}#${p.number}`, p]))

describe('linkAuthorPrs', () => {
  it('merged / closed / open PRs set merged true / false / null and carry firstCiGreen', () => {
    const rows = ['1', '2', '3'].map((n) => base('author-pr', `mstr-kiai/web-dossier#${n}`, '2026-10-04', { key: 'BCIN-9', repo: 'mstr-kiai/web-dossier', pr: `mstr-kiai/web-dossier#${n}`, prNumber: Number(n), merged: null, firstCiGreen: null, contract: [] }))
    const prs = prMap(pr('mstr-kiai/web-dossier', 1), pr('mstr-kiai/web-dossier', 2, { state: 'CLOSED', mergedAt: null, firstCiGreen: false }), pr('mstr-kiai/web-dossier', 3, { state: 'OPEN', mergedAt: null, firstCiGreen: null }))
    expect(linkAuthorPrs(rows, prs).map((r) => [r.facts.merged, r.facts.firstCiGreen])).toEqual([[true, true], [false, false], [null, null]])
  })

  it('a merged PR gives the author row its merge day (mergedAt, for turnaround); an open one gives null', () => {
    const rows = ['1', '3'].map((n) => base('author-pr', `mstr-kiai/web-dossier#${n}`, '2026-10-04', { key: 'BCIN-9', repo: 'mstr-kiai/web-dossier', pr: `mstr-kiai/web-dossier#${n}`, prNumber: Number(n), merged: null, firstCiGreen: null, contract: [] }))
    const prs = prMap(pr('mstr-kiai/web-dossier', 1, { mergedAt: '2026-10-08T23:30:00Z' }), pr('mstr-kiai/web-dossier', 3, { state: 'OPEN', mergedAt: null }))
    expect(linkAuthorPrs(rows, prs).map((r) => r.facts.mergedAt)).toEqual(['2026-10-08', null])
  })

  it("a run's own PR (reader shape: pr 'repo#n', prNumber n) joins by number, even when the PR names no key", () => {
    const row = base('author-pr', 'mstr-kiai/web-dossier#5', '2026-10-04', { key: 'BCIN-9', repo: 'mstr-kiai/web-dossier', pr: 'mstr-kiai/web-dossier#5', prNumber: 5, merged: null, firstCiGreen: null, contract: [] })
    const [out] = linkAuthorPrs([row], prMap(pr('mstr-kiai/web-dossier', 5), pr('mstr-kiai/web-dossier', 6, { keys: ['BCIN-9'] })))
    expect(out.id).toBe('author-pr:mstr-kiai/web-dossier#5')
    expect(out.facts).toMatchObject({ pr: 5, merged: true })
    expect(out.facts.prJoinedBy).toBeUndefined()
  })

  it('a run with no PR number joins the earliest PR in its repo naming its key, opened on or after the run', () => {
    const row = base('author-pr', 'BCIN-9:run1', '2026-10-04', { key: 'BCIN-9', repo: 'mstr-kiai/web-dossier', pr: null, merged: null, firstCiGreen: null, contract: [] })
    const prs = prMap(pr('mstr-kiai/web-dossier', 7, { keys: ['BCIN-9'] }), pr('mstr-kiai/web-dossier', 8, { keys: ['BCIN-9'], createdAt: '2026-09-01T00:00:00Z' }))
    const [out] = linkAuthorPrs([row], prs)
    expect(out).toMatchObject({ id: 'author-pr:mstr-kiai/web-dossier#7', facts: { pr: 7, merged: true, prJoinedBy: 'key' } })
    expect(validateRow(out).ok).toBe(true)
  })

  it('two runs that land on the same PR become one row', () => {
    const run = (id) => base('author-pr', `BCIN-9:${id}`, '2026-10-04', { key: 'BCIN-9', repo: 'mstr-kiai/web-dossier', pr: null, merged: null, firstCiGreen: null, contract: [] })
    expect(linkAuthorPrs([run('a'), run('b')], prMap(pr('mstr-kiai/web-dossier', 7, { keys: ['BCIN-9'] })))).toHaveLength(1)
  })
})

describe('linkDefects', () => {
  it('fills mergedPrs from the GitHub evidence and the workflow from pipeline / run joins', () => {
    const rows = [
      base('defect', 'BCIN-1', '2026-10-02', { labels: ['ai-discovered'], mergedPrs: 0 }),
      base('defect', 'BCIN-2', '2026-10-02', { labels: ['ai-filed'], mergedPrs: 0 }),
      base('defect', 'BCIN-3', '2026-10-02', { labels: ['ai-filed'], mergedPrs: 0 }),
      base('pipeline-tc', '2026-10-01:J:TC1', '2026-10-01', { tc: 'TC1', jiraKeys: ['BCIN-1'] }),
      base('run-finding', 'BCIN-1140-web:r1:I-01', '2026-10-01', { kind: 'finding', jiraKey: 'BCIN-2', verdict: 'real' }),
    ]
    const out = linkDefects(rows, { 'BCIN-1': 2 })
    expect(out.filter((r) => r.lane === 'defect').map((r) => [r.id, r.facts.mergedPrs, r.facts.workflow])).toEqual([
      ['defect:BCIN-1', 2, 'pipeline'], ['defect:BCIN-2', 0, 'qa-test-run'], ['defect:BCIN-3', 0, 'other'],
    ])
  })
})

describe('linkDefects: the TC named in the ticket (owner 2026-11-16)', () => {
  const tc = (id) => base('pipeline-tc', `2026-10-01:J:${id}`, '2026-10-01', { tc: id, jiraKeys: [] })
  const defect = (key, tcIds) => base('defect', key, '2026-10-02', { labels: ['ai-filed'], mergedPrs: 0, tcIds })
  const workflows = (rows) => linkDefects(rows).filter((r) => r.lane === 'defect').map((r) => [r.id, r.facts.workflow])

  it('a defect whose ticket names a pipeline TC is pipeline-filed', () => {
    expect(workflows([tc('BCIN-9416_12'), defect('BCIN-1', ['TC1_01', 'BCIN-9416_12'])])).toEqual([['defect:BCIN-1', 'pipeline']])
  })

  it('a named TC that is not a pipeline TC, or no TC, leaves it other', () => {
    expect(workflows([tc('BCIN-9416_12'), defect('BCIN-1', ['BCIN-10482_16']), defect('BCIN-2', [])])).toEqual([
      ['defect:BCIN-1', 'other'], ['defect:BCIN-2', 'other'],
    ])
  })

  it('the run join still comes first', () => {
    const rows = [tc('BCIN-9416_12'), defect('BCIN-1', ['BCIN-9416_12']),
      base('run-finding', 'BCIN-1140-web:r1:I-01', '2026-10-01', { kind: 'finding', jiraKey: 'BCIN-1', verdict: 'real' })]
    expect(workflows(rows)).toEqual([['defect:BCIN-1', 'qa-test-run']])
  })

  it('an old stored defect with no tcIds fact still works', () => {
    const old = base('defect', 'BCIN-3', '2026-10-02', { labels: ['ai-filed'], mergedPrs: 0 })
    expect(workflows([tc('BCIN-9416_12'), old])).toEqual([['defect:BCIN-3', 'other']])
  })
})

describe('linkDefects: the Jira Regression field (owner 2026-11-17)', () => {
  const defect = (key, regression, tcIds = []) => base('defect', key, '2026-10-02', { labels: ['ai-discovered'], mergedPrs: 0, tcIds, regression })
  const linked = (rows) => linkDefects(rows).filter((r) => r.lane === 'defect').map((r) => [r.id, r.facts.workflow, r.facts.workflowBasis])

  it('Yes is Automation review (pipeline); Found by new feature testing is New feature test (qa-test-run)', () => {
    expect(linked([defect('BCIN-1', 'yes'), defect('BCIN-2', 'new-feature')])).toEqual([
      ['defect:BCIN-1', 'pipeline', 'regression-field'], ['defect:BCIN-2', 'qa-test-run', 'regression-field'],
    ])
  })

  it('No, another value or an empty field leaves it other, with no basis', () => {
    expect(linked([defect('BCIN-1', 'no'), defect('BCIN-2', 'other'), defect('BCIN-3', null)])).toEqual([
      ['defect:BCIN-1', 'other', null], ['defect:BCIN-2', 'other', null], ['defect:BCIN-3', 'other', null],
    ])
  })

  it('a TC or run join comes first and names its basis', () => {
    const rows = [
      base('pipeline-tc', '2026-10-01:J:TC1_01', '2026-10-01', { tc: 'TC1_01', jiraKeys: ['BCIN-1'] }),
      base('pipeline-tc', '2026-10-01:J:TC2_01', '2026-10-01', { tc: 'TC2_01', jiraKeys: [] }),
      base('run-finding', 'BCIN-1140-web:r1:I-01', '2026-10-01', { kind: 'finding', jiraKey: 'BCIN-2', verdict: 'real' }),
      defect('BCIN-1', 'new-feature'), defect('BCIN-2', 'yes'), defect('BCIN-3', 'new-feature', ['TC2_01']),
    ]
    expect(linked(rows)).toEqual([
      ['defect:BCIN-1', 'pipeline', 'pipeline-tc'], ['defect:BCIN-2', 'qa-test-run', 'run'], ['defect:BCIN-3', 'pipeline', 'ticket-tc'],
    ])
  })
})

describe('expectedDefects (run.detection recall)', () => {
  const finding = (id, jiraKey, verdict, date = '2026-10-01') => base('run-finding', `BCIN-1140-web:r1:${id}`, date, { kind: 'finding', jiraKey, verdict })
  const real = (key, extra = {}) => base('defect', key, '2026-10-10', { labels: ['ai-discovered'], resolution: 'Done', mergedPrs: 1, links: ['BCIN-1140'], ...extra })

  it('real defects on the run\'s feature within 30 days: found, misclassified or missed', () => {
    const rows = [finding('I-01', 'BCIN-5', 'real'), finding('I-02', 'BCIN-6', 'false-alarm'), real('BCIN-5'), real('BCIN-6'), real('BCIN-7')]
    const out = expectedDefects(rows, '2026-11-30')
    expect(out.map((r) => [r.id, r.facts.kind, r.facts.outcome])).toEqual([
      ['run-finding:BCIN-1140-web:r1:expected:BCIN-5', 'expected-defect', 'found'],
      ['run-finding:BCIN-1140-web:r1:expected:BCIN-6', 'expected-defect', 'misclassified'],
      ['run-finding:BCIN-1140-web:r1:expected:BCIN-7', 'expected-defect', 'missed'],
    ])
    out.forEach((r) => expect(validateRow(r)).toEqual({ ok: true, errors: [] }))
  })

  it('missed is pending until 30 days after the run; not-real, unlinked or late defects are not expected', () => {
    const rows = [finding('I-01', null, 'real', '2026-11-20'), real('BCIN-7', { created: '2026-11-21' }), real('BCIN-8', { links: [] }), real('BCIN-9', { mergedPrs: 0, resolution: 'Duplicate' })]
    const later = { ...real('BCIN-10'), date: '2027-01-15' }
    expect(expectedDefects([...rows, later], '2026-11-30').map((r) => [r.id, r.facts.outcome])).toEqual([])
    const recent = [finding('I-01', null, 'real', '2026-11-20'), { ...real('BCIN-7'), date: '2026-11-21' }]
    expect(expectedDefects(recent, '2026-11-30').map((r) => r.facts.outcome)).toEqual(['pending'])
  })
})
