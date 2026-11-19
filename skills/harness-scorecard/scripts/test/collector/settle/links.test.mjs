import { describe, expect, it } from 'vitest'
import { linkDefects } from '../../../lib/collector/settle/links.mjs'
import { validateRow } from '../../../lib/ledger/schema.mjs'

const source = { kind: 'test', ref: 't', hash: null, readAt: '2026-11-14T00:00:00Z' }
const base = (lane, id, date, facts, extra = {}) => ({ id: `${lane}:${id}`, lane, date, project: 'BCIN', view: null, job: null, model: null, source, facts, ...extra })
const pr = (repo, n, extra = {}) => ({ repo, number: n, state: 'MERGED', createdAt: '2026-10-05T00:00:00Z', mergedAt: '2026-10-06T00:00:00Z', firstCiGreen: true, keys: [], tcs: [], ...extra })
const prMap = (...prs) => new Map(prs.map((p) => [`${p.repo}#${p.number}`, p]))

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

describe('expected defects are no longer settled per run (SPEC-nft-authentic §4.4)', () => {
  it('links exports no expectedDefects: run.detection reads corrected defect rows in the metric', async () => {
    const links = await import('../../../lib/collector/settle/links.mjs')
    expect(links.expectedDefects).toBeUndefined()
  })
})


describe('linkDefects: automation-review rows are pipeline evidence too (T20)', () => {
  const areview = (tcId, jiraKeys) => base('pipeline-tc', `areview:afternoon:2026-10-01:J:${tcId}`, '2026-10-01', { origin: 'areview', tc: tcId, jiraKeys })
  const defect = (key, extra = {}) => base('defect', key, '2026-10-02', { labels: ['ai-filed'], mergedPrs: 0, ...extra })
  const basis = (rows) => linkDefects(rows).filter((r) => r.lane === 'defect').map((r) => [r.id, r.facts.workflow, r.facts.workflowBasis])

  it('a Jira key on an areview row joins its defect to the pipeline, like a Grok row', () => {
    expect(basis([defect('BCIN-7'), areview('TC7', ['BCIN-7'])])).toEqual([['defect:BCIN-7', 'pipeline', 'pipeline-tc']])
  })

  it('a TC named in the ticket counts when only automation-review saw it fail', () => {
    expect(basis([defect('BCIN-8', { tcIds: ['TC8'] }), areview('TC8', [])])).toEqual([['defect:BCIN-8', 'pipeline', 'ticket-tc']])
  })
})
