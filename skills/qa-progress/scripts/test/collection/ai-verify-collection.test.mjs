import { afterEach, expect, test } from 'vitest'
import { AI_VERIFY_SOURCE_IDS, definitionsFor } from '../../lib/sources/definitions.mjs'
import { FIRST_CAPTURE, PERIOD_START, workspace } from './fixtures/workspace.mjs'

const spaces = []
afterEach(() => spaces.splice(0).forEach(space => space.cleanup()))
const open = () => { const space = workspace(); spaces.push(space); return space }

function aiVerifyPackage(sourceId, issues = []) {
  const [definition] = definitionsFor([{ sourceId }])
  return { schema: 'qa-progress-source-package/v1', search: [{ jql: definition.query,
    pages: [{ token: null, response: { issues } }] }] }
}

test.each(AI_VERIFY_SOURCE_IDS)('public collect persists a complete empty %s inventory and receipt', async sourceId => {
  const space = open()
  const result = await space.collect({ now: FIRST_CAPTURE, actor: 'qa-progress-collector',
    principal: 'fixture-package-reader', periodStart: PERIOD_START, sources: [{ sourceId }] }, aiVerifyPackage(sourceId))

  expect(result).toMatchObject({ exitCode: 0, operation: 'collect', disposition: 'complete',
    effects: { externalWrites: 0 } })
  expect(result.saved).toHaveLength(2)
  expect(result.saved.every(item => item.readback)).toBe(true)
  const status = await space.status({ sources: [{ sourceId }], asOf: FIRST_CAPTURE })
  expect(status.inventories[0]).toMatchObject({ sourceId, status: 'complete', currentMatches: 0, members: [],
    receipt: { status: 'complete', definition: { sourceId, fieldsRequested: ['labels', 'issuetype', 'status', 'resolution', 'comment'] },
      history: { status: 'not-required' } } })
})

const issue = (id, key, labels, comments, total = comments.length) => ({ id: String(id), key,
  fields: { labels, comment: { startAt: 0, maxResults: 20, total, comments: comments.map(body => ({ body })) } } })

async function collectOne(sourceId, issues) {
  const space = open()
  const result = await space.collect({ now: FIRST_CAPTURE, actor: 'qa-progress-collector',
    principal: 'fixture-package-reader', periodStart: PERIOD_START, sources: [{ sourceId }] }, aiVerifyPackage(sourceId, issues))
  const status = await space.status({ sources: [{ sourceId }], asOf: FIRST_CAPTURE })
  return { result, inventory: status.inventories[0] }
}

test('pass source stores the immutable id, deduplicates both migration labels, and parses not-reproducible', async () => {
  const both = issue(71001, 'RTT-101', ['ai-fix-confirmation', 'ai-verify-pass'], [
    { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text:
      'ai-verify: pass not-reproducible — cannot reproduce on build 0700' }] }] }])
  const duplicate = structuredClone(both)
  const { result, inventory } = await collectOne('ai-verify-pass', [both, duplicate])

  expect(result).toMatchObject({ exitCode: 0, disposition: 'complete' })
  expect(inventory).toMatchObject({ status: 'complete', currentMatches: 1, members: [{ issueId: '71001', key: 'RTT-101',
    outcome: 'pass', code: 'not-reproducible', note: 'cannot reproduce on build 0700', reasonComment: 'ok' }] })
})

test('failed and blocked sources persist parsed reasons and expose missing or malformed comments as unknown', async () => {
  const failed = await collectOne('ai-verify-failed', [
    issue(71002, 'RTT-102', ['ai-verify-failed'], ['ai-verify: failed regression-found — sorting still crashes']),
    issue(71003, 'RTT-103', ['ai-verify-failed'], ['worker note without a verification line']),
    { id: '71004', key: 'RTT-104', fields: { labels: ['ai-verify-failed'] } },
  ])
  expect(failed.result).toMatchObject({ exitCode: 0, disposition: 'complete' })
  expect(failed.inventory.members).toMatchObject([
    { issueId: '71002', key: 'RTT-102', outcome: 'failed', code: 'regression-found',
      note: 'sorting still crashes', reasonComment: 'ok' },
    { issueId: '71003', key: 'RTT-103', outcome: 'failed', code: 'unknown', note: '', reasonComment: 'missing' },
    { issueId: '71004', key: 'RTT-104', outcome: 'failed', code: 'unknown', note: '', reasonComment: 'missing' },
  ])

  const blocked = await collectOne('ai-verify-blocked', [
    issue(71005, 'RTT-105', ['ai-verify-blocked'], ['ai-verify: blocked env-down — login returned 502']),
  ])
  expect(blocked.result).toMatchObject({ exitCode: 0, disposition: 'complete' })
  expect(blocked.inventory.members).toMatchObject([{ issueId: '71005', key: 'RTT-105', outcome: 'blocked',
    code: 'env-down', note: 'login returned 502', reasonComment: 'ok' }])
})

test('public collect extracts a blocked reason after an ADF hard break without external writes', async () => {
  const body = { type: 'doc', content: [{ type: 'paragraph', content: [
    { type: 'text', text: 'Bot run 42' }, { type: 'hardBreak' },
    { type: 'text', text: 'ai-verify: blocked env-down — login returned 502' },
  ] }] }
  const { result, inventory } = await collectOne('ai-verify-blocked', [
    { id: '71009', key: 'RTT-109', fields: { labels: ['ai-verify-blocked'], comment: {
      startAt: 0, maxResults: 20, total: 1, comments: [{ body }],
    } } },
  ])

  expect(result).toMatchObject({ exitCode: 0, disposition: 'complete', effects: { externalWrites: 0 } })
  expect(inventory).toMatchObject({ status: 'complete', members: [{ issueId: '71009', key: 'RTT-109',
    outcome: 'blocked', code: 'env-down', note: 'login returned 502', reasonComment: 'ok' }] })
})

test('declared comment truncation keeps the source partial and does not claim the available comment is complete', async () => {
  const { result, inventory } = await collectOne('ai-verify-blocked', [
    issue(71006, 'RTT-106', ['ai-verify-blocked'], ['ai-verify: blocked env-down — maybe newest'], 3),
  ])

  expect(result).toMatchObject({ exitCode: 0, disposition: 'partial' })
  expect(result.gaps).toContainEqual({ sourceId: 'ai-verify-blocked', code: 'comments-truncated', issueId: '71006',
    key: 'RTT-106', returned: 1, total: 3 })
  expect(inventory).toMatchObject({ status: 'partial', completeWatermark: null, members: [{ issueId: '71006', key: 'RTT-106',
    outcome: 'blocked', code: 'unknown', note: '', reasonComment: 'truncated' }] })
})

test.each(['constructor', '__proto__', 'prototype', 'unknown'])(
  'public collect ignores malformed outcome %s and retains the label-derived verification', async outcome => {
    const { result, inventory } = await collectOne('ai-verify-failed', [
      issue(71007, 'RTT-107', ['ai-verify-failed'], [`ai-verify: ${outcome} unexpected note`]),
    ])
    expect(result).toMatchObject({ exitCode: 0, disposition: 'complete', effects: { externalWrites: 0 } })
    expect(inventory).toMatchObject({ status: 'complete', currentMatches: 1, members: [{
      issueId: '71007', key: 'RTT-107', outcome: 'failed', code: 'unknown', note: '', reasonComment: 'missing',
    }] })
  })

test.each(['ai-verify-pass', 'ai-fix-confirmation'])(
  'public collect retains a September defect verified in October via %s', async label => {
    const space = open()
    const oldDefect = issue(71008, 'RTT-108', [label], ['ai-verify: pass — verified October 25'])
    const sourcePackage = { schema: 'qa-progress-source-package/v1', search: [{
      jql: 'labels in (ai-verify-pass, ai-fix-confirmation) ORDER BY created ASC',
      pages: [{ token: null, response: { issues: [{ ...oldDefect, fields: { ...oldDefect.fields,
        created: '2026-09-20T10:00:00+08:00', issuetype: { name: 'Defect' } } }] } }],
    }] }
    const now = '2026-10-25T10:00:00+08:00'
    const result = await space.collect({ now, actor: 'qa-progress-collector', principal: 'fixture-package-reader',
      periodStart: PERIOD_START, sources: [{ sourceId: 'ai-verify-pass' }] }, sourcePackage)
    expect(result).toMatchObject({ exitCode: 0, disposition: 'complete', effects: { externalWrites: 0 } })
    const status = await space.status({ sources: [{ sourceId: 'ai-verify-pass' }], asOf: now })
    expect(status.inventories[0]).toMatchObject({ status: 'complete', currentMatches: 1,
      members: [{ issueId: '71008', key: 'RTT-108', outcome: 'pass', reasonComment: 'ok' }],
      receipt: { history: { status: 'not-required' } } })
  })
