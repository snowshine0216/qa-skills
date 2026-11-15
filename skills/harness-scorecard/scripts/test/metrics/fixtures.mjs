// Row builders for metric tests. Only the fields a metric reads are meaningful.
const source = { kind: 'test', ref: 'test', hash: null, readAt: '2026-11-14T00:00:00Z' }

export const tc = (id, facts = {}, extra = {}) => ({
  id: `pipeline-tc:2026-11-01:JOB:${id}`, lane: 'pipeline-tc', date: '2026-11-01',
  project: null, view: 'LibraryHome', job: 'JOB', model: null, source,
  facts: { tc: id, triage: 'script', hand: null, fallbackReason: null, jiraKeys: [], ...facts },
  corrections: [], verdictOverride: null, ...extra,
})

export const fix = (tcId, facts = {}, extra = {}) => ({
  id: `fix:grok:${tcId}`, lane: 'fix', date: '2026-11-02', project: null, view: 'LibraryHome', job: 'JOB', model: null, source,
  facts: { tc: tcId, step: 'handed', bounced: false, after: null, merged: false, risky: null, ...facts },
  corrections: [], verdictOverride: null, ...extra,
})

export const defect = (key, facts = {}, extra = {}) => ({
  id: `defect:${key}`, lane: 'defect', date: '2026-11-05', project: key.split('-')[0], view: null, job: null, model: null, source,
  facts: { key, labels: ['ai-discovered'], resolution: null, archived: false, mergedPrs: 0, tcs: [], ...facts },
  corrections: [], verdictOverride: null, ...extra,
})

export const allSources = (...ids) => new Map(ids.map((id) => [id, { status: 'ok' }]))

export const GROK_SOURCES = ['grok-summary-json', 'grok-hand-report', 'grok-fix-artifacts']
