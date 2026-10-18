import { afterEach, expect, test } from 'vitest'
import { createEvidenceStore } from '../../../../../lib/q4-workflow/evidence/store.mjs'
import { eventRecordId } from '../../lib/ledger/ids.mjs'
import { CUSTOMER_JQL, PERSONAL_ACCOUNT, featureJql, firstCapturePackage, secondCapturePackage, failedSecondPagePackage,
  changedHistoryPackage } from './fixtures/jira-package.mjs'
import { FIRST_CAPTURE, SECOND_CAPTURE, SOURCES, collectRequest, workspace } from './fixtures/workspace.mjs'

const spaces = []
afterEach(() => spaces.splice(0).forEach(space => space.cleanup()))
const open = () => { const space = workspace(); spaces.push(space); return space }
const inventory = (result, sourceId, release) => result.inventories.find(item =>
  item.sourceId === sourceId && (release === undefined || item.selection.release === release))
const member = (item, key) => item.members.find(entry => entry.key === key)
const membershipOf = item => Object.fromEntries(item.members.map(entry => [entry.key, [entry.membership, entry.reason]]))

test('AC01/AC02/AC70 first capture retains customer membership reasons, independent feature releases and full-page receipts', async () => {
  const space = open()
  const collected = await space.collect(collectRequest(FIRST_CAPTURE), firstCapturePackage())
  expect(collected).toMatchObject({ exitCode: 0, operation: 'collect', disposition: 'complete', effects: { externalWrites: 0 } })
  const status = await space.status({ sources: SOURCES, asOf: FIRST_CAPTURE })
  const customer = inventory(status, 'customer-rca')
  expect(membershipOf(customer)).toEqual({
    'BCIN-1': ['member', 'created-in-period'], 'BCED-2': ['member', 'unresolved-carryover'],
    'BCFR-3': ['excluded', 'only-non-substantive-activity-after-period-start'],
    'BCDA-4': ['member', 'substantive-follow-through'], 'BCVE-5': ['member', 'unresolved-at-period-start'],
    'BCIN-6': ['member', 'reopened-after-period-start'],
    'BCIN-7': ['excluded', 'resolved-before-period-without-later-activity'],
    'BCFR-8': ['member', 'substantive-follow-through'] })
  expect(customer.members.every(entry => entry.personalCredit.state === 'not-established')).toBe(true)
  const receipt = customer.receipt
  expect(receipt.definition).toMatchObject({ query: CUSTOMER_JQL, principal: 'fixture-package-reader',
    site: 'strategyagile.atlassian.net', secretNames: ['JIRA_BASE_URL', 'JIRA_EMAIL', 'JIRA_API_TOKEN'] })
  expect(receipt.search).toMatchObject({ status: 'complete', terminalReached: true })
  expect(receipt.search.pages.map(page => page.issueCount)).toEqual([4, 4])
  expect(receipt.search.pages.every(page => /^[0-9a-f]{64}$/.test(page.responseDigest))).toBe(true)
  expect(receipt.history.issues.map(issue => [issue.key, issue.status])).toEqual([['BCFR-3', 'complete'],
    ['BCDA-4', 'complete'], ['BCVE-5', 'complete'], ['BCIN-6', 'complete'], ['BCFR-8', 'complete']])
  expect(receipt.fieldCoverage.customfield_10355).toEqual({ acquired: 8, missing: 0 })
  expect(receipt.completeness).toMatchObject({ permissions: 'not-proven', history: 'complete-for-required-issues' })
  expect(receipt.asOf).toBe(FIRST_CAPTURE)
  const october = inventory(status, 'feature-obligations', '26.10')
  expect(october.receipt.definition.query).toBe(featureJql('26.10'))
  expect(october.receipt.definition.query).not.toMatch(/project|10355|Test Automation/)
  expect(member(october, 'FEAT-1')).toMatchObject({ issueId: '20001', membership: 'member', selectedRelease: '26.10',
    returnedReleases: [{ id: '3002610', name: '26.10' }], owner: { accountId: PERSONAL_ACCOUNT } })
  const december = inventory(status, 'feature-obligations', '26.12')
  expect(december).toMatchObject({ status: 'complete', currentMatches: 0, claims: { wholePeriodZero: false } })
  expect(december.gaps).toContainEqual(expect.objectContaining({ code: 'zero-current-matches-not-whole-period-zero' }))
  expect(status.card).toContain('- feature-obligations 26.12: complete; last successful 2026-10-13T10:00:00+08:00; ' +
    '0 current matches (not a whole-quarter zero)')
})

test('AC03/AC05 day two keeps last successful as-of, removed and moved members, and a new issue beside the denied-history gap', async () => {
  const space = open()
  await space.collect(collectRequest(FIRST_CAPTURE), firstCapturePackage())
  const second = await space.collect(collectRequest(SECOND_CAPTURE), secondCapturePackage())
  expect(second).toMatchObject({ exitCode: 0, disposition: 'partial' })
  const status = await space.status({ sources: SOURCES, asOf: SECOND_CAPTURE })
  const customer = inventory(status, 'customer-rca')
  expect(customer).toMatchObject({ status: 'partial', asOf: SECOND_CAPTURE,
    lastSuccessful: { asOf: FIRST_CAPTURE }, completeWatermark: FIRST_CAPTURE })
  expect(member(customer, 'BCED-2')).toMatchObject({ membership: 'member', currentMatch: 'not-matching',
    firstSeenAsOf: FIRST_CAPTURE, lastSeenAsOf: FIRST_CAPTURE, departedAsOf: SECOND_CAPTURE })
  expect(member(customer, 'BCIN-9')).toMatchObject({ membership: 'member', reason: 'created-in-period', firstSeenAsOf: SECOND_CAPTURE })
  expect(member(customer, 'BCDA-4')).toMatchObject({ membership: 'member', reason: 'substantive-follow-through',
    currentClassification: { membership: 'unknown', reason: 'history-denied' } })
  expect(customer.gaps).toContainEqual(expect.objectContaining({ code: 'history-denied', key: 'BCDA-4' }))
  const november = inventory(status, 'feature-obligations', '26.11')
  expect(member(november, 'FEAT-4')).toMatchObject({ membership: 'member', currentMatch: 'not-matching',
    departedAsOf: SECOND_CAPTURE, ownerHistory: [{ at: '2026-10-14T09:00:00+08:00', fieldId: 'customfield_10520',
      from: PERSONAL_ACCOUNT, to: '5c00000000000000000000aa' }] })
  expect(status.card).toContain(`customer-rca: partial; last successful ${FIRST_CAPTURE}`)
})

test('AC03/AC04 a failed or denied read never becomes a successful empty census or advances the watermark', async () => {
  const space = open()
  await space.collect(collectRequest(FIRST_CAPTURE), firstCapturePackage())
  await space.collect(collectRequest(SECOND_CAPTURE), failedSecondPagePackage())
  const status = await space.status({ sources: SOURCES, asOf: SECOND_CAPTURE })
  const customer = inventory(status, 'customer-rca')
  expect(customer).toMatchObject({ status: 'partial', completeWatermark: FIRST_CAPTURE, lastSuccessful: { asOf: FIRST_CAPTURE } })
  expect(customer.receipt.search).toMatchObject({ status: 'failed', terminalReached: false })
  expect(member(customer, 'BCVE-5')).toMatchObject({ membership: 'member', currentMatch: 'unknown' })
  expect(member(customer, 'BCIN-1')).toMatchObject({ currentMatch: 'matching', lastSeenAsOf: SECOND_CAPTURE })
  const denied = open()
  const deniedPackage = { ...firstCapturePackage(), search: firstCapturePackage().search.map(entry =>
    ({ ...entry, pages: [{ token: null, error: { status: 403 } }] })) }
  const result = await denied.collect(collectRequest(FIRST_CAPTURE), deniedPackage)
  expect(result).toMatchObject({ exitCode: 3, disposition: 'failed' })
  expect(result.saved.every(save => save.readback)).toBe(true)
  const deniedStatus = await denied.status({ sources: SOURCES, asOf: FIRST_CAPTURE })
  expect(inventory(deniedStatus, 'customer-rca')).toMatchObject({ status: 'denied', lastSuccessful: null,
    completeWatermark: null, currentMatches: null, members: [] })
  expect(deniedStatus.card).toContain('customer-rca: denied; no successful read yet')
})

test('AC04 restart re-extraction keeps the accepted event envelope and changed immutable bytes conflict', async () => {
  const space = open()
  const first = await space.collect(collectRequest(FIRST_CAPTURE), firstCapturePackage())
  const exactReplay = await space.collect(collectRequest(FIRST_CAPTURE), firstCapturePackage())
  expect(exactReplay.runId).toBe(first.runId)
  expect(exactReplay.saved.every(save => save.replay)).toBe(true)
  const restartedAt = '2026-10-13T10:05:00+08:00'
  const restarted = await space.collect(collectRequest(restartedAt, { actor: 'qa-progress-restart' }),
    firstCapturePackage())
  expect(restarted.events).toMatchObject({ accepted: 0, replayed: first.events.accepted, conflicts: [] })
  const store = createEvidenceStore({ fixtureRoot: space.store })
  const event = await store.read(eventRecordId('jira:strategyagile:issue:10008:changelog:9081'))
  expect(event).toMatchObject({ actor: 'qa-progress-collector', recordedAt: FIRST_CAPTURE })
  expect(event.history).toHaveLength(1)
  const conflicted = await space.collect(collectRequest(SECOND_CAPTURE), changedHistoryPackage())
  expect(conflicted).toMatchObject({ disposition: 'partial', events: { conflicts: [
    { sourceKey: 'jira:strategyagile:issue:10008:changelog:9081', code: 'SOURCE_CONFLICT' }] } })
  expect((await store.read(eventRecordId('jira:strategyagile:issue:10008:changelog:9081'))).snapshot.items[0].toString).toBe('26.12')
  const status = await space.status({ sources: SOURCES, asOf: SECOND_CAPTURE })
  expect(inventory(status, 'customer-rca').completeWatermark).toBe(restartedAt)
})
