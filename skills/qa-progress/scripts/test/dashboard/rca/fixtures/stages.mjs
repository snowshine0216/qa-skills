import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { sha256, verifiedBytes } from '../../../../lib/dashboard/source.mjs'
import { calendarRange } from '../../../../lib/dashboard/calendar/dates.mjs'
import { RCA_STAGES } from '../../../../lib/dashboard/rca/stage-join.mjs'
import { openRecordStore } from '../../../../lib/dashboard/record-schema.mjs'
import { retainApplicationSource } from '../../../../lib/dashboard/record-store.mjs'
function coverageMode(claims, mode) {
  if (mode === 'early') return claims.map(c => ({ ...c, observedAt: c.window.start, knowledgeCutoff: c.window.start }))
  if (mode === 'daily') return claims.flatMap(c => ['2026-10-25', '2026-10-26', '2026-10-27']
    .map(date => ({ ...c, window: calendarRange(date, date) })))
  if (mode === 'partial') return [...claims, { ...claims.find(c => c.stage === 'posted'), read: 'partial',
    observedAt: '2026-11-03T01:00:00Z', window: calendarRange('2026-10-26', '2026-10-26') }]
  return claims
}
function nativeEvents(mode) {
  const events = RCA_STAGES.map((stage, index) => ({ nativeEventId: `synthetic-event-${index}`, revision: 1,
    provider: 'synthetic.example.test', issueId: '1', episodeId: 'synthetic-episode-1', stage,
    eventTime: '2026-10-25T01:00:00Z', observedAt: '2026-11-01T01:00:00Z', artifactId: `synthetic-artifact-${index}`,
    summary: `Synthetic ${stage} evidence`, link: 'https://synthetic.example.test/browse/SYN-1' }))
  if (!['unorderable', 'mixed', 'identity'].includes(mode)) return events
  const posted = events[2]
  if (mode === 'identity') return [{ ...posted, nativeEventId: null, summary: 'Synthetic unidentified posted revision 1' },
    { ...posted, nativeEventId: null, revision: 2, stage: 'draft-approved', artifactId: 'synthetic-identity-draft',
      eventTime: '2026-10-26T01:00:00Z', summary: 'Synthetic unidentified draft revision 2' }]
  return [{ ...posted, revision: mode === 'mixed' ? 1 : null, summary: `Synthetic ${mode} posted evidence` },
    { ...posted, stage: 'draft-approved', revision: null, artifactId: 'synthetic-unorderable-draft',
      summary: `Synthetic ${mode} draft evidence` }]
}
export function syntheticStageSource(root, mode = 'complete') {
  const events = nativeEvents(mode)
  const bytes = JSON.stringify({ designation: 'Synthetic native-stage consumer fixture; no production authority', events })
  mkdirSync(join(root, 'synthetic'), { recursive: true }); writeFileSync(join(root, 'synthetic/native.json'), bytes)
  const reference = { path: 'synthetic/native.json', sha256: sha256(bytes) }
  const original = JSON.parse(verifiedBytes(root, reference))
  const proof = original.events.map(event => ({ nativeEventId: event.nativeEventId, revision: event.revision, reference }))
  return { id: 'synthetic-native-stages', type: 'rca-native-stage-fixture', ...reference,
    updatedAt: '2026-11-01T01:00:00Z', inputs: [reference], gaps: [], items: [],
    rcaStageEvidence: { designation: original.designation, events: original.events.map(event => ({ ...event, proofRef: reference })), proofs: proof,
      coverage: coverageMode(RCA_STAGES.map(stage => ({ stage, population: 'rca-stage-events/v1', read: 'complete',
        historicalCoverage: 'complete', observedAt: '2026-11-01T01:00:00Z',
        knowledgeCutoff: '2026-11-01T01:00:00Z', gaps: [],
        window: { start: '2026-10-24T16:00:00Z', end: '2026-10-27T16:00:00Z', timeZone: 'Asia/Shanghai', bounds: '[start,end)' }, proofRefs: [reference] })), mode) } }
}
export function retainSyntheticStages(fixture, mode) {
  const source = syntheticStageSource(fixture.root, mode), db = openRecordStore(fixture.appDbPath)
  try { db.exec('BEGIN IMMEDIATE'); retainApplicationSource(db, source); db.exec('COMMIT') }
  finally { db.close() }
  return source
}
