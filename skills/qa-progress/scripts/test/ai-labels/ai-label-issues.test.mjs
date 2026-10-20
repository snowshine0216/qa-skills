import { afterEach, expect, test } from 'vitest'
import { DAY1, DAY2, DAY3 } from '../confirm/fixtures/confirm-space.mjs'
import { collectRequest } from '../collection/fixtures/workspace.mjs'
import { aiLabelIssueRecordId, factsDigestOf } from '../../lib/ai-labels/sources.mjs'
import { AI_LABEL_SOURCES, OCT20_LABELLED, OCT20_UNLABELLED, WINDOW_BOUND, aiLabelPackage, aiLabelSpace, jiraIssue,
  storedAiLabelIssue } from './fixtures/ai-label-package.mjs'

// T13-10 (addendum A1 §4, amendment R13.2-R13.5): collect keeps one qa-progress-ai-label-issue record per issue key
// across both AI-label sources, appending a revision only when its facts digest changes.
const spaces = []
afterEach(() => spaces.splice(0).forEach(space => space.cleanup()))
const open = () => { const space = aiLabelSpace(); spaces.push(space); return space }

const ALL_KEYS = [...OCT20_LABELLED, ...OCT20_UNLABELLED].map(issue => issue.key)
const revisionsOf = async (space, issueKey) => (await storedAiLabelIssue(space, issueKey)).history.map(revision => revision.snapshot)
const latestOf = async (space, issueKey) => (await storedAiLabelIssue(space, issueKey)).snapshot
const without = (issues, ...keys) => issues.filter(issue => !keys.includes(issue.key))
const replaced = (issues, key, fields) => issues.map(issue => (issue.key === key ? jiraIssue(issue.id, key, fields) : issue))

const FACTS = { aiLabels: ['ai-discovered'], issuetype: 'Defect', createdAt: '2026-10-06T10:00:00+08:00', presence: 'listed',
  reporterIsOwner: true, q4Tracked: false }

test('T13-10 each issue key gets one ai-label-issue record with the addendum §4 payload, first seen and fetched at the run', async () => {
  const space = open()
  await space.collectAiLabels(DAY1, aiLabelPackage())
  const record = await storedAiLabelIssue(space, 'SYN-402')
  expect(record.id).toMatch(/^qp-ailabel-[0-9a-f]{40}$/)
  expect(record.id).toBe(aiLabelIssueRecordId('SYN-402'))
  expect(record.snapshot).toEqual({ schema: 'qa-progress/v1', type: 'ai-label-issue', issueKey: 'SYN-402', project: 'SYN',
    issuetype: 'Defect', createdAt: '2026-10-06T10:00:00+08:00', aiLabels: ['ai-discovered'], signal: 'label', reporterIsOwner: true,
    q4Tracked: false, presence: 'listed', factsDigest: factsDigestOf(FACTS), firstSeenAt: DAY1, fetchedAt: DAY1 })
  expect(await latestOf(space, 'SYN-503')).toMatchObject({ issueKey: 'SYN-503', issuetype: 'Story', aiLabels: [], signal: 'miss-scan',
    reporterIsOwner: false, q4Tracked: true, presence: 'listed' })
  const revisions = await Promise.all(ALL_KEYS.map(async key => (await revisionsOf(space, key)).length))
  expect(revisions).toEqual(ALL_KEYS.map(() => 1))
})

test('T13-10 R13.3 the facts digest covers aiLabels, issuetype, createdAt, presence, reporterIsOwner and q4Tracked only', () => {
  const changed = [{ aiLabels: ['ai-discovered', 'ai-filed'] }, { issuetype: 'Story' }, { createdAt: '2026-10-06T11:00:00+08:00' },
    { presence: 'gone' }, { reporterIsOwner: false }, { q4Tracked: true }]
  for (const change of changed) expect(factsDigestOf({ ...FACTS, ...change }), Object.keys(change)[0]).not.toBe(factsDigestOf(FACTS))
  expect(factsDigestOf({ ...FACTS, signal: 'miss-scan', project: 'OTHER', issueKey: 'SYN-999', fetchedAt: DAY2 })).toBe(factsDigestOf(FACTS))
})

test('T13-10 R13.4 an unchanged rerun appends nothing and keeps fetchedAt; a changed digest appends a revision fetched at the run, firstSeenAt kept', async () => {
  const space = open()
  await space.collectAiLabels(DAY1, aiLabelPackage())
  await space.collectAiLabels(DAY2, aiLabelPackage())
  expect(await latestOf(space, 'SYN-401')).toMatchObject({ firstSeenAt: DAY1, fetchedAt: DAY1 })
  const labelled = replaced(replaced(replaced(OCT20_LABELLED, 'SYN-406', { created: '2026-10-14T10:00:00.000+0800',
    labels: ['ai-filed', 'regression'] }), 'SYN-402', { created: '2026-10-06T10:00:00.000+0800', labels: ['ai-discovered'] }),
  'SYN-407', { created: '2026-10-15T10:00:00.000+0800', labels: ['ai-filed', 'ai-assisted'] })
  const candidates = replaced(replaced(OCT20_UNLABELLED, 'SYN-503', { created: '2026-10-13T09:00:00.000+0800', labels: ['Xuyin_Q4_2026'],
    ownerReported: false }), 'SYN-504', { created: '2026-10-16T09:00:00.000+0800', labels: ['xuyin_q4_2026'] })
  const nowLabelled = jiraIssue(96001, 'SYN-501', { created: '2026-10-07T09:00:00.000+0800', labels: ['ai-discovered'] })
  await space.collectAiLabels(DAY3, aiLabelPackage({ labelled: [...labelled, nowLabelled], candidates: without(candidates, 'SYN-501') }))
  expect((await revisionsOf(space, 'SYN-501')).map(revision => [revision.signal, revision.aiLabels, revision.firstSeenAt, revision.fetchedAt]))
    .toEqual([['miss-scan', [], DAY1, DAY1], ['label', ['ai-discovered'], DAY1, DAY3]])
  expect((await revisionsOf(space, 'SYN-503')).map(revision => revision.issuetype)).toEqual(['Story', 'Defect'])
  expect((await revisionsOf(space, 'SYN-504')).map(revision => revision.q4Tracked)).toEqual([false, true])
  expect((await revisionsOf(space, 'SYN-407')).map(revision => revision.reporterIsOwner)).toEqual([false, true])
  for (const key of ['SYN-402', 'SYN-406', 'SYN-409']) expect((await revisionsOf(space, key)).length, key).toBe(1)
})

test('T13-10 R13.5 a key returned by both queries in one run takes the label signal, whatever the source order', async () => {
  for (const sources of [[{ sourceId: 'ai-labels' }, { sourceId: 'ai-label-candidates' }],
    [{ sourceId: 'ai-label-candidates' }, { sourceId: 'ai-labels' }]]) {
    const space = open()
    const labelledTwin = jiraIssue(96001, 'SYN-501', { created: '2026-10-07T09:00:00.000+0800', labels: ['ai-filed'] })
    await space.collectAiLabels(DAY1, aiLabelPackage({ labelled: [labelledTwin] }), sources)
    const revisions = await revisionsOf(space, 'SYN-501')
    expect(revisions.map(revision => [revision.signal, revision.aiLabels]), sources[0].sourceId).toEqual([['label', ['ai-filed']]])
  }
})

test('T13-10 R13.2 an issue gone from both complete reads gets presence gone with its last labels and signal; it reappears as listed', async () => {
  const space = open()
  await space.collectAiLabels(DAY1, aiLabelPackage())
  await space.collectAiLabels(DAY2, aiLabelPackage({ labelled: without(OCT20_LABELLED, 'SYN-409'), candidates: without(OCT20_UNLABELLED, 'SYN-506') }))
  expect(await latestOf(space, 'SYN-409')).toMatchObject({ presence: 'gone', aiLabels: ['ai-assisted'], signal: 'label',
    issuetype: 'Defect', createdAt: '2026-10-20T10:30:00+08:00', firstSeenAt: DAY1, fetchedAt: DAY2,
    factsDigest: factsDigestOf({ ...FACTS, aiLabels: ['ai-assisted'], createdAt: '2026-10-20T10:30:00+08:00', presence: 'gone' }) })
  expect(await latestOf(space, 'SYN-506')).toMatchObject({ presence: 'gone', aiLabels: [], signal: 'miss-scan' })
  await space.collectAiLabels(DAY3, aiLabelPackage({ labelled: without(OCT20_LABELLED, 'SYN-409') }))
  expect((await revisionsOf(space, 'SYN-409')).map(revision => revision.presence)).toEqual(['listed', 'gone'])
  expect((await revisionsOf(space, 'SYN-506')).map(revision => [revision.presence, revision.signal, revision.fetchedAt]))
    .toEqual([['listed', 'miss-scan', DAY1], ['gone', 'miss-scan', DAY2], ['listed', 'miss-scan', DAY3]])
  expect((await revisionsOf(space, 'SYN-401')).length).toBe(1)
})

// A synthetic issuetype the store scanner refuses, so the miss check is withheld.
const unsafeCandidate = jiraIssue(96009, 'SYN-509', { created: '2026-10-18T09:00:00.000+0800', issuetype: 'password=synthetic-value' })
const INCOMPLETE_RUNS = [
  ['a partial miss check', { candidateFailure: 'partial' }],
  ['a failed miss check', { candidateFailure: 'failed' }],
  ['a failed label read', { labelledFailure: 'failed' }],
  ['a withheld miss check', { candidates: [...without(OCT20_UNLABELLED, 'SYN-506'), unsafeCandidate] }],
]

test.each(INCOMPLETE_RUNS)('T13-10 R13.2 %s marks nothing gone', async (_name, options) => {
  const space = open()
  await space.collectAiLabels(DAY1, aiLabelPackage())
  await space.collectAiLabels(DAY2, aiLabelPackage({ labelled: without(OCT20_LABELLED, 'SYN-409'),
    candidates: without(OCT20_UNLABELLED, 'SYN-506'), ...options }))
  for (const key of ['SYN-409', 'SYN-506']) expect((await revisionsOf(space, key)).map(revision => revision.presence), key).toEqual(['listed'])
  expect(await storedAiLabelIssue(space, 'SYN-509')).toBeNull()
})

test('T13-10 R13.2 a single-source run marks nothing gone', async () => {
  for (const sourceId of ['ai-labels', 'ai-label-candidates']) {
    const space = open()
    await space.collectAiLabels(DAY1, aiLabelPackage())
    await space.collectAiLabels(DAY2, aiLabelPackage({ labelled: without(OCT20_LABELLED, 'SYN-409'),
      candidates: without(OCT20_UNLABELLED, 'SYN-506') }), [{ sourceId }])
    for (const key of ['SYN-409', 'SYN-506']) expect((await latestOf(space, key)).presence, `${sourceId} ${key}`).toBe('listed')
  }
})

test('T13-10 R13.7 a later collect with a weekly periodStart still asks from the tracking start and marks nothing gone', async () => {
  const space = open()
  await space.collectAiLabels(DAY1, aiLabelPackage())
  const weekly = await space.collect(collectRequest(DAY2, { sources: AI_LABEL_SOURCES, periodStart: '2026-10-15T00:00:00+08:00' }),
    aiLabelPackage())
  expect(weekly).toMatchObject({ exitCode: 0, disposition: 'complete' })
  const status = await space.aiLabelStatus(DAY2)
  expect(status.inventories.map(inventory => inventory.receipt.definition.query.match(/created >= "([^"]+)"/)[1]))
    .toEqual([WINDOW_BOUND, WINDOW_BOUND])
  for (const key of ALL_KEYS) expect((await revisionsOf(space, key)).map(revision => revision.presence), key).toEqual(['listed'])
})
