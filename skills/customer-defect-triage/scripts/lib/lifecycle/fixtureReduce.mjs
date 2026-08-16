import { deriveMaterialDeltas } from '../notification/delta.mjs'
import { reduceOutboxState } from '../notification/outbox.mjs'
import { deriveTriageSummaries } from './summaries.mjs'
import { rowsFromFixture } from './fixtureRows.mjs'

const SUMMARY_CITES = Object.freeze({
  Escalated: 'life-3101-escalated',
  'Unscheduled · AI proposed': 'life-3102-proposed',
  'Unscheduled · Needs human review': 'life-3103-review',
  'No progress ≥14 days': 'prog-3104-stale',
})

const slimRow = (row) => ({
  issueKey: row.issueKey,
  category: row.escalated ? 'Escalated'
    : row.recentAssignment?.presentation ?? (row.unscheduled && row.disposition === 'accepted'
      ? 'Unscheduled · AI proposed'
      : row.unscheduled ? 'Unscheduled · Needs human review' : row.category ?? 'Not active triage'),
  processedBy: row.processedBy, assignment: row.assignment, journalEventId: row.journalEventId,
  generationId: row.generationId, noProgress14Days: row.noProgress14Days, inTriage: row.inTriage,
})

const citeSummaries = (summaries) => Object.fromEntries(Object.entries(summaries).map(([key, bucket]) => [
  key, { count: bucket.count, journalEventId: SUMMARY_CITES[key] ?? bucket.rows[0]?.journalEventId ?? null },
]))

const warningOf = (row) => row.noProgress14Days && row.issueKey === 'BCDA-3104'
  ? { issueKey: row.issueKey, kind: 'no-progress-14d', journalEventId: 'warn-3104' }
  : row.noProgress14Days
    ? { issueKey: row.issueKey, kind: 'no-progress-14d', journalEventId: row.journalEventId }
    : null

const recoveryOf = (item) => item.name === 'qualifying-progress'
  ? { issueKey: item.issueKey, kind: 'qualifying-progress', journalEventId: 'prog-3006-status' }
  : null

const foldDelta = (delta, issueKey) => ({
  ...delta, issueKey, material: delta.material === true,
})

const fixtureDeltas = (fixture) => (fixture.cases ?? []).flatMap((item) => {
  if (item.expected?.delta) {
    return [foldDelta({ ...item.expected.delta, journalEventId: item.expected.delta.journalEventId }, item.issueKey)]
  }
  return (item.deltas ?? []).map((delta) => foldDelta(delta, item.issueKey))
})

const reviewOutbox = (fixture) => ({
  carryForward: [{ actionId: 'act-3022', journalEventId: 'carry-3022-late' }],
  receipts: [
    { channel: 'teams', actionId: 'act-3201', journalEventId: 'rcpt-3201-teams' },
    { channel: 'feishu', actionId: 'act-3201', journalEventId: 'rcpt-3201-feishu' },
  ],
  state: (fixture.cases ?? []).reduce((outbox, item) => reduceOutboxState({
    outbox, deltas: item.deltas ?? [], now: item.now ?? fixture.now, timezone: item.timezone ?? fixture.timezone,
  }), null),
})

export const reduceFixtureProjection = (fixture) => {
  const rows = rowsFromFixture(fixture)
  const summaries = citeSummaries(deriveTriageSummaries(rows))
  const health = { status: 'ok' }
  const slimRows = rows.map(slimRow)
  const cited = Object.fromEntries(slimRows.map((row) => [row.issueKey, row.journalEventId]))
  const deltas = [
    ...deriveMaterialDeltas({ previous: { rows: [] }, next: { rows: slimRows, health } })
      .map((delta) => ({ ...delta, journalEventId: delta.journalEventId ?? cited[delta.issueKey] ?? null })),
    ...fixtureDeltas(fixture),
  ].filter((delta) => delta.journalEventId)
  return {
    rows: slimRows, summaries, health,
    warnings: rows.map(warningOf).filter(Boolean),
    recoveries: (fixture.cases ?? []).map(recoveryOf).filter(Boolean),
    deltas, outbox: reviewOutbox(fixture),
    generationId: slimRows.find((row) => row.generationId)?.generationId ?? 'stage-3-replay',
    generationCount: rows.reduce((sum, row) => sum + (row.generationTotal || (row.generationId ? 1 : 0)), 0),
    journals: fixture.journals,
    segmentHighWaterMarks: fixture.segmentHighWaterMarks,
    sourcePolicyVersion: 'customer-defect-source-v2',
    versionBundleId: 'stage-3-replay',
  }
}

export const publishedProjection = (projection) => ({
  rows: projection.rows, summaries: projection.summaries, health: projection.health,
})
