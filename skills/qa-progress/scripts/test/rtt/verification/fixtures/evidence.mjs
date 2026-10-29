export const observation = (outcome = 'pass', overrides = {}) => ({
  site: 'strategyagile.atlassian.net', sourceId: 'ai-verify-' + outcome, observedAt: '2026-10-29T00:00:00Z',
  issue: { id: '42', key: 'OLD-1', self: 'https://strategyagile.atlassian.net/rest/api/3/issue/42',
    fields: { labels: ['ai-verify-' + outcome] } },
  comments: { status: 'complete', terminalReached: true, entries: [{ id: 'c1', body: 'ai-verify: ' + outcome,
    created: '2026-10-27T10:00:00+0800' }] },
  history: { status: 'complete', terminalReached: true, entries: [] }, ...overrides,
})
