// The JSON API passes the signed codebook (ledger.codebook) to the metrics and the queue.
import { describe, expect, it } from 'vitest'
import { apiResponse } from '../../lib/ui/api.mjs'
import { codebookOrNull } from '../../lib/metrics/codebook.mjs'

const source = { kind: 'test', ref: 't', hash: null, readAt: '2026-11-17T00:00:00Z' }
const receipt = (sourceId) => ({ sourceId, status: 'ok', startedAt: '2026-11-17T00:00:00Z', finishedAt: '2026-11-17T00:00:01Z', itemsRead: 1, itemsExpected: null, quarantined: [], warnings: [], error: null })
const escape = {
  id: 'defect:BCIN-60', lane: 'defect', date: '2026-11-05', project: 'BCIN', view: null, job: null, model: null, source,
  facts: { labels: [], escapeState: 'confirmed', missedAt: 'run', escapeFeature: 'BCIN-100', escapeLabelInJira: true }, corrections: [], verdictOverride: null,
}
const codebook = codebookOrNull('| code | label | definition |\n|---|---|---|\n| env-gap | Environment gap | d |\n\nSigned: owner, 2026-11-20')
const ledger = (extra = {}) => ({ rows: [escape], receipts: [receipt('jira'), receipt('qa-test-run')], ...extra })
const get = (path, l) => apiResponse(path, new URLSearchParams(), l, '2026-11-17')
const byCode = (body) => body.results.find((r) => r.metricId === 'escape.by-code')

describe('apiResponse with a codebook', () => {
  it('without one, escape.by-code is unavailable and no escape-code card is listed', () => {
    expect(byCode(get('/api/results', ledger()).body)).toMatchObject({ state: 'unavailable', reason: 'NO_CODEBOOK' })
    expect(get('/api/queue', ledger()).body.items.map((i) => i.kind)).not.toContain('escape-code')
  })

  it('with one, escape.by-code counts and the queue asks for the code', () => {
    expect(byCode(get('/api/results', ledger({ codebook })).body)).toMatchObject({ state: 'ok', byCode: { 'not-coded': 1 } })
    expect(get('/api/queue', ledger({ codebook })).body.items.map((i) => i.id)).toEqual(['escape-code:defect:BCIN-60'])
  })
})

describe('/api/coverage lists label conflicts (an AI claim label and ai-missed, SPEC-stage-3 §1)', () => {
  const marked = (key, facts) => ({ ...escape, id: `defect:${key}`, facts: { ...escape.facts, escapeState: 'ai-found', ...facts } })
  const rows = [
    marked('BCIN-62', { escapeConflict: true }),
    marked('BCIN-61', { escapeConflict: true }),
    marked('BCIN-63', { escapeConflict: true, escapeFeature: undefined }),
    marked('BCIN-64', {}),
  ]
  it('the keys of marked defects with escapeConflict, in key order', () => {
    expect(get('/api/coverage', ledger({ rows })).body.labelConflicts).toEqual(['BCIN-61', 'BCIN-62'])
  })
  it('an empty list when there are none', () => {
    expect(get('/api/coverage', ledger()).body.labelConflicts).toEqual([])
  })
})

describe('/api/coverage lists stuck units (SPEC-no-silent-pending §3)', () => {
  const finding = (issueId, date) => ({
    id: `run-finding:BCIN-6386:r1:${issueId}`, lane: 'run-finding', date, project: 'BCIN', view: null, job: null, model: null, source,
    facts: { kind: 'finding', feature: 'BCIN-6386', run: 'r1', issueId, title: issueId, issueKind: 'confirmed', verdict: null, jiraKey: null, runState: 'finished', inProgress: false },
    corrections: [], verdictOverride: null,
  })
  it('none when every pending unit has its card or a later date', () => {
    expect(get('/api/coverage', ledger({ rows: [finding('I-01', '2026-11-01'), finding('I-02', '2026-11-15')] })).body.stuckUnits).toEqual([])
  })
})
