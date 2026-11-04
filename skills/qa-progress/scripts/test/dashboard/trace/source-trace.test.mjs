import { describe, expect, it } from 'vitest'
import { sourceTrace } from '../../../lib/dashboard/trace/source-trace.mjs'

const window = { start: '2026-10-28T16:00:00.000Z', end: '2026-11-04T16:00:00.000Z', timeZone: 'Asia/Shanghai', bounds: '[start,end)' }
const rttDefinition = (sourceId, query) => ({ sourceId, query, fields: ['labels', 'comment'], pageSize: 100, kind: 'ai-verify' })
const RTT_KEY = '["local","jira-rtt-verification"]'
const attempt = (adapter, descriptor, sourceKey = RTT_KEY, extra = {}) => ({ attemptId: 'a-1', state: 'partial',
  request: { syncStart: '2026-10-29', syncEnd: '2026-11-04', timeZone: 'Asia/Shanghai', window,
    requestedSources: [{ sourceKey, adapter, descriptor }], ...extra } })
const run = (receipt, state = 'partial', sourceKey = RTT_KEY) => ({ sourceKey, state,
  startedAt: '2026-11-04T01:50:54.403Z', finishedAt: '2026-11-04T01:56:50.275Z', receipt })
const page = (issueCount, terminal = true) => ({ index: 0, issueCount, terminal })

describe('sourceTrace for a Jira RTT read', () => {
  const definitions = [rttDefinition('ai-verify-pass', 'labels in (ai-verify-pass) ORDER BY created ASC'),
    rttDefinition('ai-verify-failed', 'labels = ai-verify-failed ORDER BY created ASC')]
  const evidence = {
    sources: [
      { sourceId: 'ai-verify-pass', search: { status: 'failed', terminalReached: false, pages: [], issues: [], error: { code: 'READ_FAILURE', status: null } } },
      { sourceId: 'ai-verify-failed', search: { status: 'complete', terminalReached: true, pages: [page(2)], issues: [{}, {}] } }],
    requests: [
      { method: 'POST', path: '/rest/api/3/search/jql', error: { code: 'READ_FAILURE', status: null } },
      { method: 'POST', path: '/rest/api/3/search/jql', responseSha256: 'x' }],
  }
  const receipt = { reason: 'RTT_SEARCH_INCOMPLETE', actualScope: { site: 'synthetic.atlassian.net', definitions },
    gaps: [{ code: 'current-state-only' }, { code: 'verification-event-time-missing' }, { code: 'verification-event-time-missing' }],
    rejectedMembers: [], source: { id: 'jira-rtt:abc', path: 'p', sha256: 'abc' } }

  it('lists each JQL with its fields, page size, pages read, terminal flag and failure', () => {
    const trace = sourceTrace({ attempt: attempt('jira-rtt/v1', { definitions }), run: run(receipt), evidence })
    expect(trace).toMatchObject({ schema: 'qa-progress-source-trace/v1', attemptId: 'a-1', sourceKey: RTT_KEY,
      sourceId: 'jira-rtt-verification', provider: 'jira', site: 'synthetic.atlassian.net', state: 'partial',
      startedAt: '2026-11-04T01:50:54.403Z', finishedAt: '2026-11-04T01:56:50.275Z', durationMs: 355872,
      syncRange: { startDate: '2026-10-29', endDate: '2026-11-04', start: window.start, end: window.end, timeZone: 'Asia/Shanghai', backfill: false } })
    expect(trace.queries).toEqual([
      { sourceId: 'ai-verify-pass', language: 'jql', query: 'labels in (ai-verify-pass) ORDER BY created ASC', fields: ['labels', 'comment'],
        pageSize: 100, status: 'failed', terminalReached: false, pages: 0, issues: 0, error: { code: 'READ_FAILURE', status: null } },
      { sourceId: 'ai-verify-failed', language: 'jql', query: 'labels = ai-verify-failed ORDER BY created ASC', fields: ['labels', 'comment'],
        pageSize: 100, status: 'complete', terminalReached: true, pages: 1, issues: 2, error: null }])
  })

  it('falls back to the sealed request paths, marked untimed, when the receipt predates the timing log', () => {
    const trace = sourceTrace({ attempt: attempt('jira-rtt/v1', { definitions }), run: run(receipt), evidence })
    expect(trace.requests).toEqual({ timing: 'not-recorded', summary: { count: 2, failed: 1, slowestMs: null, totalMs: null },
      entries: [
        { index: 0, method: 'POST', path: '/rest/api/3/search/jql', ok: false, status: null, code: 'READ_FAILURE', durationMs: null },
        { index: 1, method: 'POST', path: '/rest/api/3/search/jql', ok: true, status: null, code: null, durationMs: null }] })
  })

  it('uses the receipt timing log when one was recorded', () => {
    const requestLog = [{ index: 0, method: 'POST', path: '/rest/api/3/search/jql', startedMs: 0, durationMs: 360000, ok: false, status: 504, code: 'READ_FAILURE' }]
    const trace = sourceTrace({ attempt: attempt('jira-rtt/v1', { definitions }), run: run({ ...receipt, requestLog }), evidence })
    expect(trace.requests).toEqual({ timing: 'recorded', summary: { count: 1, failed: 1, slowestMs: 360000, totalMs: 360000 },
      entries: [{ index: 0, method: 'POST', path: '/rest/api/3/search/jql', ok: false, status: 504, code: 'READ_FAILURE', durationMs: 360000 }] })
  })

  it('says why the source is partial: the run reason, each incomplete query and each gap with its count', () => {
    const trace = sourceTrace({ attempt: attempt('jira-rtt/v1', { definitions }), run: run(receipt), evidence })
    expect(trace.why).toEqual([
      { code: 'RTT_SEARCH_INCOMPLETE' },
      { code: 'QUERY_INCOMPLETE', sourceId: 'ai-verify-pass', status: 'failed', error: 'READ_FAILURE' },
      { code: 'current-state-only', count: 1 },
      { code: 'verification-event-time-missing', count: 2 }])
  })

  it('records a Backfill request in the captured range', () => {
    const trace = sourceTrace({ attempt: attempt('jira-rtt/v1', { definitions }, RTT_KEY, { backfill: true }), run: run(receipt), evidence })
    expect(trace.syncRange.backfill).toBe(true)
  })
})

describe('sourceTrace for the other providers', () => {
  it('reads GitHub pages and the terminal flag from the receipt acquisition', () => {
    const key = '["local","github-automation-prs"]'
    const definitions = [{ sourceId: 'automation-prs', query: 'repo:o/r is:pr label:"Test Automation"', fields: ['title'] }]
    const receipt = { actualScope: { repository: 'o/r', definitions }, gaps: [],
      acquisition: { status: 'complete', terminalReached: true, error: null, omissions: [], pages: [page(100), page(100), page(31)] } }
    const trace = sourceTrace({ attempt: attempt('github-automation-prs/v1', { definitions }, key), run: run(receipt, 'succeeded', key), evidence: null })
    expect(trace).toMatchObject({ sourceId: 'github-automation-prs', provider: 'github', site: 'o/r', why: [] })
    expect(trace.queries).toEqual([{ sourceId: 'automation-prs', language: 'github', query: 'repo:o/r is:pr label:"Test Automation"',
      fields: ['title'], pageSize: null, status: 'complete', terminalReached: true, pages: 3, issues: 231, error: null }])
    expect(trace.requests).toEqual({ timing: 'none', summary: null, entries: [] })
  })

  it('reads attribution query status from the sealed capture reads', () => {
    const key = '["local","jira-issue-attribution"]'
    const definitions = [{ sourceId: 'ai-labels', query: 'labels in (ai-filed)', fields: ['labels'], pageSize: 100 }]
    const evidence = { reads: [{ definition: definitions[0], search: { status: 'complete', terminalReached: true, pages: [page(25)], issues: new Array(25).fill({}) } }] }
    const trace = sourceTrace({ attempt: attempt('jira-issue-attribution/v1', { provider: 'synthetic.atlassian.net', definitions }, key),
      run: run({ actualScope: { provider: 'synthetic.atlassian.net', definitions }, gaps: [] }, 'succeeded', key), evidence })
    expect(trace).toMatchObject({ provider: 'jira', site: 'synthetic.atlassian.net' })
    expect(trace.queries[0]).toMatchObject({ sourceId: 'ai-labels', pages: 1, issues: 25, status: 'complete', terminalReached: true })
  })

  it('reads the RCA JQL that actually ran from its sealed snapshot', () => {
    const key = '["local","jira-rca-candidates"]'
    const descriptor = { site: 'https://synthetic.atlassian.net', definition: { query: 'template', fields: ['summary'], pageSize: 100 } }
    const evidence = { source: { query: 'project = SYN AND resolved >= "2026-10-28 12:00"' },
      coverage: { status: 'failed', terminalReached: false, pages: [page(1, false)] }, items: [{}] }
    const trace = sourceTrace({ attempt: attempt('jira-rca-candidates/v1', descriptor, key),
      run: run({ reason: 'RCA_SELECTOR_INCOMPLETE', gaps: [{ code: 'selector-incomplete' }] }, 'partial', key), evidence })
    expect(trace).toMatchObject({ provider: 'jira', site: 'synthetic.atlassian.net' })
    expect(trace.queries).toEqual([{ sourceId: 'rca-candidates', language: 'jql', query: 'project = SYN AND resolved >= "2026-10-28 12:00"',
      fields: ['summary'], pageSize: 100, status: 'failed', terminalReached: false, pages: 1, issues: 1, error: null }])
    expect(trace.why.map(item => item.code)).toEqual(['RCA_SELECTOR_INCOMPLETE', 'QUERY_INCOMPLETE', 'selector-incomplete'])
  })

  it('names a retained file as a disk read with no provider query', () => {
    const key = '["local","feature-labels-20261026"]'
    const descriptor = { id: 'feature-labels-20261026', path: 'output/x.json', sha256: 'f', type: 'item-snapshot' }
    const trace = sourceTrace({ attempt: attempt('retained-local/v1', descriptor, key), run: run({ gaps: [] }, 'succeeded', key), evidence: null })
    expect(trace).toMatchObject({ sourceId: 'feature-labels-20261026', provider: 'retained-file', site: null, queries: [],
      file: { path: 'output/x.json', sha256: 'f' }, why: [] })
  })

  it('still shows the captured queries and the failure when a read wrote no evidence', () => {
    const definitions = [rttDefinition('ai-verify-pass', 'labels in (ai-verify-pass) ORDER BY created ASC')]
    const trace = sourceTrace({ attempt: attempt('jira-rtt/v1', { site: 'synthetic.atlassian.net', definitions }),
      run: run({ reason: 'RTT_UNAVAILABLE' }, 'failed'), evidence: null })
    expect(trace.queries).toEqual([{ sourceId: 'ai-verify-pass', language: 'jql', query: 'labels in (ai-verify-pass) ORDER BY created ASC',
      fields: ['labels', 'comment'], pageSize: 100, status: null, terminalReached: null, pages: null, issues: null, error: null }])
    expect(trace.why).toEqual([{ code: 'RTT_UNAVAILABLE' }])
    expect(trace.site).toBe('synthetic.atlassian.net')
  })
})
