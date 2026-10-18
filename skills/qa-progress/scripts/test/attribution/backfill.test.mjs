import { afterEach, expect, test } from 'vitest'
import { PERSONAL, attribution, classifications, records } from './fixtures/records.mjs'
import { githubSearch } from '../collection/fixtures/github-package.mjs'
import { FIRST_CAPTURE, SECOND_CAPTURE, collectRequest, workspace } from '../collection/fixtures/workspace.mjs'

const spaces = []
afterEach(() => spaces.splice(0).forEach(space => space.cleanup()))
const open = () => { const space = workspace(); spaces.push(space); return space }
const backfillRequest = (items, now = FIRST_CAPTURE) => ({ now, actor: 'qa-progress-backfill', records: items })
const attributionView = async space => (await space.status({ views: ['attribution'], asOf: SECOND_CAPTURE })).attribution
const keysOf = findings => findings.map(finding => finding.findingId)

test('AC07 discovery, filing and assistance stay independent axes', async () => {
  const space = open()
  expect(await space.backfill(backfillRequest(records))).toMatchObject({ exitCode: 0, accepted: 9, replayed: 0, conflicts: [] })
  const view = await attributionView(space)
  const finding = id => view.findings.find(item => item.findingId === id)
  expect([finding('F1').discovery.mode, finding('F1').filing.mode]).toEqual(['human', 'ai'])
  expect([finding('F2').discovery.mode, finding('F2').filing.mode]).toEqual(['ai', 'human'])
  expect([finding('F3').discovery.mode, finding('F3').assistance.mode]).toEqual(['customer', 'ai'])
  expect(finding('F4').discovery.mode).toBe('joint')
  expect(view.discoveries.byMode).toEqual({ human: 2, ai: 1, joint: 1, customer: 1, unknown: 0 })
  expect(view.assistance.byMode).toMatchObject({ ai: 1 })
})

test('AC08 duplicates, rejections and uncertain imports stay visible without inflating discoveries or personal credit', async () => {
  const space = open()
  await space.backfill(backfillRequest(records))
  const view = await attributionView(space)
  expect(keysOf(view.discoveries.unique)).toEqual(['F1', 'F2', 'F3', 'F4', 'F7'])
  expect(keysOf(view.retained.duplicates)).toEqual(['F5'])
  expect(keysOf(view.retained.rejected)).toEqual(['F6'])
  expect(view.reconciliation).toEqual([{ issueKey: 'BCED-37', findingIds: ['F8', 'F9'], reason: 'uncertain-duplicate' }])
  expect(view.filing.issues).toBe(5)
  expect(view.personalCredit.established).toEqual([
    { findingId: 'F1', axis: 'discovery', accountId: PERSONAL, provenance: 'source-backed' },
    { findingId: 'F4', axis: 'discovery', accountId: PERSONAL, provenance: 'source-backed' },
    { findingId: 'F7', axis: 'discovery', accountId: PERSONAL, provenance: 'attested' }])
  expect(view.personalCredit.notEstablished).toEqual([
    { findingId: 'F1', axis: 'filing', accountId: 'qa-bot-synthetic', reason: 'bot-identity-alone' },
    { findingId: 'F2', axis: 'filing', accountId: PERSONAL, reason: 'issue-author-alone' }])
  expect(view.shares.overall).toEqual({ state: 'unavailable', reason: 'reviewed-membership-incomplete' })
  expect(view.shares.conditional).toMatchObject({ label: 'conditional-on-known-attribution', aiOnly: 0.2, joint: 0.2 })
})

test('AC09 attested history keeps unknown dates and record times, reimport is a no-op and inferred facts are refused', async () => {
  const space = open()
  await space.backfill(backfillRequest(records))
  const again = await space.backfill(backfillRequest([records[6]], SECOND_CAPTURE))
  expect(again).toMatchObject({ exitCode: 0, accepted: 0, replayed: 1 })
  const recalled = (await attributionView(space)).findings.find(item => item.findingId === 'F7')
  expect(recalled).toMatchObject({ provenance: { kind: 'attested' }, discovery: { date: null }, recordedAt: FIRST_CAPTURE })
  const changed = await space.backfill(backfillRequest([attribution('F1', 'BCIN-31', { discovery: { mode: 'ai', people: [], date: null } })]))
  expect(changed).toMatchObject({ accepted: 0, conflicts: [{ key: 'finding:F1', code: 'SOURCE_CONFLICT' }] })
  expect((await attributionView(space)).findings.find(item => item.findingId === 'F1').discovery.mode).toBe('human')
  const inferred = await space.backfill(backfillRequest([{ ...records[0], findingId: 'F10', attempts: 3 }]))
  expect(inferred).toMatchObject({ exitCode: 1, error: 'INVALID_RECORD' })
  expect((await attributionView(space)).findings.map(item => item.findingId)).not.toContain('F10')
})

test('AC06 sourced PR classifications and links join the PR population; a replacement adds no start or discovery', async () => {
  const space = open()
  const sources = [{ sourceId: 'automation-prs' }]
  await space.collect(collectRequest(FIRST_CAPTURE, { sources }), { schema: 'qa-progress-source-package/v1', search: [],
    changelog: {}, github: githubSearch() })
  await space.backfill(backfillRequest(classifications))
  const [prs] = (await space.status({ sources, asOf: FIRST_CAPTURE })).inventories
  const pr = number => prs.members.find(member => member.number === number)
  expect(pr(101).classification).toEqual({ value: 'maintenance', basis: 'title', evidenceRef: null, history: 1 })
  expect(pr(103).classification).toMatchObject({ value: 'mixed', basis: 'title', evidenceRef: 'pr:103:body' })
  expect(pr(104).classification).toMatchObject({ value: 'unknown', basis: 'not-classified' })
  expect(pr(102).links).toEqual([{ relation: 'replaced-by', target: { kind: 'pull-request', number: 101 } }])
  expect(pr(101).links).toEqual([{ relation: 'delivers', target: { kind: 'repair-task', id: 'task-export-flake' } }])
  expect(prs.members.every(member => member.starts === 'not-from-pr-discovery')).toBe(true)
})
