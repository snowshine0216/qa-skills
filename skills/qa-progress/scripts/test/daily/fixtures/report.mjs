export const syntheticDailyReport = overrides => ({
  schema: 'qa-progress-daily/v1',
  runId: 'ui-fixture-20261025',
  window: { start: '2026-10-24T10:00:00.000Z', end: '2026-10-25T10:00:00.000Z', bounds: '[start,end)', timeZone: 'Asia/Shanghai' },
  generatedAt: '2026-10-25T10:00:00.000Z',
  status: 'partial',
  streams: [
    { id: 'rtt', name: 'RTT verification', state: 'complete', handled: 4, succeeded: 1, failed: 1, blocked: 1, inProgress: 1, quality: 'Recorded outcome time', details: [
      { time: '2026-10-25T09:00:00.000Z', item: 'SYNTHETIC-1', outcome: 'failed', reason: '<img src=x onerror=alert(1)>', note: 'Synthetic escaped-content check' },
      { time: '2026-10-25T08:00:00.000Z', item: 'SYNTHETIC-2', outcome: 'succeeded', reason: 'Synthetic pass', note: 'This detail is not expanded' },
      { time: '2026-10-25T07:00:00.000Z', item: 'SYNTHETIC-3', outcome: 'blocked', reason: 'Synthetic environment block', note: 'Blocked example' },
    ], trend: null },
    { id: 'script-fix', name: 'Script fix', state: 'unavailable', handled: null, succeeded: null, failed: null, blocked: null, inProgress: null, quality: 'unavailable', details: [], trend: null },
    { id: 'rca', name: 'RCA', state: 'partial', handled: 0, succeeded: 0, failed: 0, blocked: 0, inProgress: 0, quality: 'partial source', details: [], trend: null },
    { id: 'feature-testing', name: 'Feature testing', state: 'complete', handled: 0, succeeded: 0, failed: 0, blocked: 0, inProgress: 0, quality: 'No runs', details: [], trend: null },
  ],
  rca: { added: null, funnel: null, state: 'unavailable' },
  sources: [{ id: 'qa-plans', state: 'failed', reason: 'Synthetic unavailable source', gaps: [
    { code: 'run-malformed', sourcePath: 'sha256:source-fixture', message: 'Synthetic source-level gap' },
  ] }],
  gaps: [{ code: 'source-unavailable', sourceId: 'qa-plans', sourcePath: 'sha256:source-fixture', message: 'Synthetic fixture has no source data' }],
  confirmation: { batchId: null, items: [], lines: [], backlog: { count: 2, items: [], reference: 'synthetic-confirm-batches' } },
  provenance: [],
  ...overrides,
})
