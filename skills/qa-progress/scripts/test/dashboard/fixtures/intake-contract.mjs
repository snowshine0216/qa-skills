export const evidenceBytes = '{}'
export const packageBytes = 'immutable ZIP fixture'
export function richSnapshot() {
  const lineage = { executionId: 'SYN/run', relation: 'execution', views: [{ key: 'SYN/view', summary: { tc: { total: null } }, candidates: [{}] }],
    retestDossiers: ['audit/I-01.md', { sourceRef: null }] }
  return { schema: 'qa-progress-review-items/v1', observedAt: '2026-10-26T00:00:00Z', sourceRef: 'fixture',
    coverage: { state: 'partial', unknown: null }, gaps: ['legacy-gap', { code: 'fixture-gap', keys: ['SYN-1'], sourceRefs: ['capture.json'] }],
    streams: [{ id: 'feature-testing', handled: null, executions: [lineage] }],
    inputs: [{ path: 'evidence.json', sha256: null }],
    items: [{ id: 'good', key: 'SYN-1', kind: 'membership', stream: 'rtt', eventTime: null,
      metadata: { labels: ['ai-discovered'], assistance: { state: null }, candidateEvidence: [{}], lineage,
        opaque: { toString: 7, nested: [null, {}, 'retained'] } } }] }
}
export function changed(value, path, replacement) {
  const [key, ...rest] = path.split('.')
  const next = rest.length ? changed(value[key], rest.join('.'), replacement) : replacement
  return Array.isArray(value) ? value.map((entry, index) => String(index) === key ? next : entry) : { ...value, [key]: next }
}
const arrayPaths = ['gaps', 'streams', 'streams.0.executions', 'streams.0.executions.0.views',
  'streams.0.executions.0.retestDossiers', 'inputs', 'items.0.metadata.labels', 'items.0.metadata.candidateEvidence',
  'items.0.metadata.lineage.views', 'items.0.metadata.lineage.retestDossiers', 'items.0.metadata.lineage.views.0.candidates',
  'gaps.1.keys', 'gaps.1.sourceRefs']
const objectPaths = ['items.0.metadata', 'items.0.metadata.assistance', 'items.0.metadata.lineage',
  'items.0.metadata.lineage.views.0.summary', 'items.0.metadata.lineage.views.0.summary.tc']
const recordPaths = ['streams.0', 'streams.0.executions.0', 'streams.0.executions.0.views.0', 'inputs.0',
  'items.0.metadata.candidateEvidence.0', 'items.0.metadata.lineage.views.0', 'items.0.metadata.lineage.views.0.candidates.0']
const stringPaths = ['items.0.title', 'items.0.sourceRef', 'items.0.metadata.provider', 'items.0.metadata.repository',
  'items.0.metadata.logicalId', 'items.0.metadata.url', 'gaps.1.code', 'gaps.1.action', 'gaps.1.message',
  'gaps.1.key', 'gaps.1.sourcePath', 'streams.0.id', 'inputs.0.path', 'inputs.0.sha256']
export const malformedCases = [
  ...arrayPaths.flatMap(path => [null, {}, 'bad', 1, false].filter(value => value !== null).map(value => [path, value])),
  ...objectPaths.flatMap(path => [[], 'bad', 1, false].map(value => [path, value])),
  ...recordPaths.flatMap(path => [null, [], 'bad', 1, false].map(value => [path, value])),
  ...stringPaths.flatMap(path => [{}, [], 1, false].map(value => [path, value])),
  ...['gaps.1.keys.0', 'gaps.1.sourceRefs.0', 'items.0.metadata.labels.0'].flatMap(path => [null, {}, [], 1, false].map(value => [path, value])),
  ...['gaps.1', 'items.0.metadata.lineage.retestDossiers.0'].flatMap(path => [null, [], 1, false].map(value => [path, value])),
  ...['streams.0.handled', 'items.0.metadata.feature', 'items.0.metadata.assistance.state', 'items.0.metadata.candidateEvidence.0.humanVerdict'].map(path => [path, { toString: 3 }]),
  ...['revisions', 'aliases', 'revisionStatus', 'identityStatus', 'sourceSha256', 'intakeSourceId'].flatMap(field => [null, {}, [], [null]].map(value => [`items.0.${field}`, value])),
].map(([path, value], index) => ({ id: `malformed-${index}`, path, value }))
export const nullablePaths = [...arrayPaths, ...objectPaths]
