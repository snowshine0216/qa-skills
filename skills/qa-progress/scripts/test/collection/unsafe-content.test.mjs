import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, expect, test } from 'vitest'
import { unsafeContentOf } from '../../lib/collection/content-safety.mjs'
import { FIRST_CAPTURE, SECOND_CAPTURE, SOURCES, collectRequest, workspace } from './fixtures/workspace.mjs'
import { UNSAFE_TEXT, everySourceUnsafePackage, unrequestedDescriptionPackage, unsafeFeatureSummaryPackage,
  unsafeRequestedFieldPackage } from './fixtures/unsafe-package.mjs'

// T11-04a: collect keeps only requested changelog fields, and content the store
// scanner refuses withholds that one source behind a visible gap and receipt.
const spaces = []
afterEach(() => spaces.splice(0).forEach(space => space.cleanup()))
const open = () => { const space = workspace(); spaces.push(space); return space }
const inventory = (result, sourceId, release) => result.inventories.find(item =>
  item.sourceId === sourceId && (release === undefined || item.selection.release === release))
const reasonOf = (item, key) => item.members.find(entry => entry.key === key)?.reason

const storedDocuments = space => readdirSync(space.store).filter(name => name.endsWith('.json'))
  .map(name => JSON.parse(readFileSync(join(space.store, name), 'utf8')))
const latestSnapshots = (space, kind) => storedDocuments(space)
  .filter(document => document.kind === kind)
  .map(document => document.history.at(-1).snapshot)
const storedEvents = space => latestSnapshots(space, 'qa-progress-source-event')
const storedReceipt = (space, sourceId) => latestSnapshots(space, 'qa-progress-source-receipt')
  .find(receipt => receipt.definition.sourceId === sourceId)
const historyIdsOf = events => events.map(event => event.historyId).sort()

function expectEveryEventCoveredByAReceipt(space) {
  const covered = new Set(latestSnapshots(space, 'qa-progress-source-receipt')
    .flatMap(receipt => receipt.history.issues.map(issue => issue.issueId)))
  expect(storedEvents(space).filter(event => !covered.has(event.issueId))).toEqual([])
}

test('T11-04a an unrequested changelog field is dropped before the store, even when it would trip the scanner', async () => {
  const space = open()
  const result = await space.collect(collectRequest(FIRST_CAPTURE), unrequestedDescriptionPackage())
  expect(result).toMatchObject({ exitCode: 0, disposition: 'complete', events: { accepted: 3, conflicts: [] } })
  const events = storedEvents(space)
  expect(historyIdsOf(events)).toEqual(['9051', '9061', '9062'])
  expect(events.find(event => event.historyId === '9051').items).toEqual([
    { field: 'resolution', fieldId: 'resolution', from: null, fromString: null, to: null, toString: 'Fixed' }])
  expect(JSON.stringify(events)).not.toMatch(/description|password/i)
  const customer = inventory(result, 'customer-rca')
  expect(reasonOf(customer, 'BCDA-4')).toBe('substantive-follow-through')
  expect(reasonOf(customer, 'BCFR-3')).toBe('only-non-substantive-activity-after-period-start')
  expect(storedReceipt(space, 'customer-rca')).toMatchObject({ status: 'complete',
    events: { staged: 3, saved: 3, withheld: 0 }, contentSafety: { status: 'clean', unsafe: [] } })
  expectEveryEventCoveredByAReceipt(space)
})

test('T11-04a an unsafe requested changelog field withholds that source behind a failed receipt; other sources still save', async () => {
  const space = open()
  const result = await space.collect(collectRequest(FIRST_CAPTURE), unsafeRequestedFieldPackage())
  expect(result).toMatchObject({ exitCode: 0, disposition: 'partial', events: { accepted: 0, replayed: 0 } })
  expect(result.saved).toHaveLength(8)
  expect(result.saved.every(save => save.readback)).toBe(true)
  const unsafe = [{ kind: 'source-event', key: 'jira:strategyagile:issue:10006:changelog:9062' }]
  expect(inventory(result, 'customer-rca')).toMatchObject({ status: 'failed', lastSuccessful: null, currentMatches: null, members: [] })
  expect(result.gaps).toContainEqual(expect.objectContaining({ sourceId: 'customer-rca', code: 'unsafe-content', records: unsafe }))
  for (const release of ['26.10', '26.11', '26.12']) expect(inventory(result, 'feature-obligations', release).status).toBe('complete')
  expect(storedReceipt(space, 'customer-rca')).toMatchObject({ status: 'failed', search: { status: 'complete' },
    events: { staged: 3, saved: 0, withheld: 3 }, contentSafety: { status: 'withheld', unsafe } })
  expect(storedEvents(space)).toEqual([])
  const status = await space.status({ sources: SOURCES, asOf: FIRST_CAPTURE })
  expect(status.card).toContain('customer-rca: failed')
})

test('T11-04a unsafe requested content in a search page withholds only that release inventory', async () => {
  const space = open()
  const result = await space.collect(collectRequest(FIRST_CAPTURE), unsafeFeatureSummaryPackage())
  expect(result).toMatchObject({ exitCode: 0, disposition: 'partial' })
  const october = inventory(result, 'feature-obligations', '26.10')
  expect(october).toMatchObject({ status: 'failed', members: [] })
  expect(october.gaps).toContainEqual(expect.objectContaining({ code: 'unsafe-content',
    records: [{ kind: 'inventory-member', key: '20002' }] }))
  expect(inventory(result, 'customer-rca').status).toBe('complete')
  expect(inventory(result, 'feature-obligations', '26.11').status).toBe('complete')
  expect(JSON.stringify(latestSnapshots(space, 'qa-progress-inventory'))).not.toMatch(/password/i)
  expect(historyIdsOf(storedEvents(space))).toEqual(['9051', '9061', '9062'])
  expectEveryEventCoveredByAReceipt(space)
})

test('T11-04a rerunning a withheld or a clean collect is idempotent', async () => {
  const space = open()
  const first = await space.collect(collectRequest(FIRST_CAPTURE), unsafeRequestedFieldPackage())
  const replay = await space.collect(collectRequest(FIRST_CAPTURE), unsafeRequestedFieldPackage())
  expect(replay.runId).toBe(first.runId)
  expect(replay.saved.every(save => save.replay)).toBe(true)
  expect(replay.gaps).toEqual(first.gaps)
  expect(storedEvents(space)).toEqual([])
  const clean = await space.collect(collectRequest(SECOND_CAPTURE), unrequestedDescriptionPackage())
  expect(clean).toMatchObject({ disposition: 'complete', events: { accepted: 3, replayed: 0, conflicts: [] } })
  const cleanReplay = await space.collect(collectRequest(SECOND_CAPTURE), unrequestedDescriptionPackage())
  expect(cleanReplay).toMatchObject({ disposition: 'complete', events: { accepted: 0, replayed: 3, conflicts: [] } })
  expect(cleanReplay.saved.every(save => save.replay)).toBe(true)
  expect(historyIdsOf(storedEvents(space))).toEqual(['9051', '9061', '9062'])
  expectEveryEventCoveredByAReceipt(space)
})

test('T11-04a when every source is unsafe the collect fails with exit 3 and saves only failed receipts and inventories', async () => {
  const space = open()
  const result = await space.collect(collectRequest(FIRST_CAPTURE), everySourceUnsafePackage())
  expect(result).toMatchObject({ exitCode: 3, disposition: 'failed', events: { accepted: 0, replayed: 0, conflicts: [] } })
  expect(result.inventories.map(item => item.status)).toEqual(['failed', 'failed', 'failed', 'failed'])
  expect(storedEvents(space)).toEqual([])
  const sourceCount = result.inventories.length
  expect(readdirSync(space.store)).toHaveLength(2 * sourceCount)
  const documents = storedDocuments(space)
  expect(documents.filter(document => document.kind === 'qa-progress-source-receipt')).toHaveLength(sourceCount)
  expect(documents.filter(document => document.kind === 'qa-progress-inventory')).toHaveLength(sourceCount)
  expect(documents.map(document => document.history.map(record => record.snapshot.status)))
    .toEqual(documents.map(() => ['failed']))
  expect(latestSnapshots(space, 'qa-progress-source-receipt').map(receipt => receipt.contentSafety.status))
    .toEqual(Array(sourceCount).fill('withheld'))
})

test('T11-04a the pre-screen checks the shape the store checks, so an unsafe actor or recordedAt withholds the event', () => {
  const event = { sourceKey: 'jira:strategyagile:issue:10006:changelog:9062', payload: { items: [] } }
  const cleanRead = { observed: [], memberUpdates: {} }
  const refused = [{ kind: 'source-event', key: event.sourceKey }]
  expect(unsafeContentOf([event], cleanRead, { actor: UNSAFE_TEXT, recordedAt: FIRST_CAPTURE })).toEqual(refused)
  expect(unsafeContentOf([event], cleanRead, { actor: 'qa-progress-collector', recordedAt: UNSAFE_TEXT })).toEqual(refused)
  expect(unsafeContentOf([event], cleanRead, { actor: 'qa-progress-collector', recordedAt: FIRST_CAPTURE })).toEqual([])
})
