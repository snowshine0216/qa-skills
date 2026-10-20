import { afterEach, expect, test } from 'vitest'
import { DAY1, DAY1_BATCH, DAY1_LATER, DAY2, DAY2_BATCH, DAY3_BATCH, DETAILS, PRS, REPORTER, REVIEWER, SOURCE_REF, answer,
  confirmSpace } from './fixtures/confirm-space.mjs'
import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { pullDetail } from '../collection/fixtures/github-package.mjs'

// T13-02 (spec (b)/(c), amendments R2 and R6): confirm appends owner answers as pr-confirmation revisions bound to
// (number, factsDigest). Refusal is per item; the latest revision wins and history is kept.
const spaces = []
afterEach(() => spaces.splice(0).forEach(space => space.cleanup()))
const open = options => { const space = confirmSpace(options); spaces.push(space); return space }
const B1 = '2026-10-21-1'
const tagOf = (view, number) => view.pullRequests.find(item => item.number === number)
const FIX_TAG = '#201 fix/export-oracles-20261020 · ai-fix (results-block) · assisted: no · fixed 2 / not fixed 1 · LOC 269 (+230/−39)'

async function batched(space) {
  await space.collectPrs(DAY1)
  await space.batch(DAY1_BATCH)
  return space
}

test('T13-02 the reviewer must be the approved reviewer and sourceRef is required; nothing is saved otherwise', async () => {
  const space = await batched(open())
  const before = space.storeHash()
  expect(await space.confirm(DAY1_LATER, [answer(B1, 'P3')], { reviewer: 'another-reviewer' }))
    .toMatchObject({ exitCode: 1, error: 'HUMAN_REVIEWER_REQUIRED', save: { status: 'not-saved' } })
  expect(await space.confirm(DAY1_LATER, [answer(B1, 'P3')], { sourceRef: ' ' })).toMatchObject({ exitCode: 1, error: 'INVALID_REQUEST' })
  const unconfigured = await batched(open({ approvedReviewer: '' }))
  expect(await unconfigured.confirm(DAY1_LATER, [answer(B1, 'P3')])).toMatchObject({ exitCode: 1, error: 'HUMAN_REVIEWER_REQUIRED' })
  expect(space.storeHash()).toBe(before)
})

test('T13-02 the reviewer may also be the envelope actor', async () => {
  const space = await batched(open())
  expect(await space.confirm(DAY1_LATER, [answer(B1, 'P3')], { actor: REVIEWER })).toMatchObject({ exitCode: 0, refused: [] })
})

test('T13-02 R7 only a malformed request or an unknown batch is INVALID_REQUEST, refused whole before any write', async () => {
  const space = await batched(open())
  const before = space.storeHash()
  for (const answers of [[], [answer('2026-10-20-1', 'P1')], [answer(B1, 'P3'), answer('2026-10-20-1', 'P1')], [answer(B1, '3')],
    [answer(B1, 'P3', { kind: 'manual' })],
    [answer(B1, 'P3', { loc: -1 })], [answer(B1, 'P3', { humanAssisted: 'yes' })], [answer(B1, 'P3', { colour: 'red' })],
    [answer(B1, 'P3'), answer(B1, 'P3')], [answer(B1, 'P3', { tcsFixedCount: 1.5 })]]) {
    expect(await space.confirm(DAY1_LATER, answers), JSON.stringify(answers)).toMatchObject({ exitCode: 1, error: 'INVALID_REQUEST' })
  }
  expect(await space.run('confirm', { now: DAY1_LATER, actor: REPORTER, reviewer: REVIEWER, sourceRef: SOURCE_REF,
    answers: [answer(B1, 'P3')], note: 'x' })).toMatchObject({ exitCode: 1, error: 'INVALID_REQUEST' })
  expect(space.storeHash()).toBe(before)
})

test('T13-02 R6 refusal is per item: valid items are saved, unknown kind and blank counts are refused with a code', async () => {
  const space = await batched(open())
  const result = await space.confirm(DAY1_LATER, [answer(B1, 'P1'), answer(B1, 'P2'), answer(B1, 'P3')])
  expect(result).toMatchObject({ exitCode: 0, operation: 'confirm' })
  expect(result.saved).toEqual([{ batchId: B1, itemNo: 'P3', number: 201, basis: 'accepted-suggestion', revision: 1, replay: false }])
  expect(result.refused).toEqual([{ batchId: B1, itemNo: 'P1', number: 206, code: 'KIND_REQUIRED' },
    { batchId: B1, itemNo: 'P2', number: 202, code: 'COUNTS_REQUIRED' }])
  const other = await space.confirm(DAY1_LATER, [answer(B1, 'P1', { kind: 'other' }), answer(B1, 'P2', { tcsFixedCount: 0 })])
  expect(other.refused.map(item => item.code)).toEqual(['COUNTS_REQUIRED', 'COUNTS_REQUIRED'])
})

test('T13-02 R7 a mixed reply saves its valid items; an unknown item and an unknown kind are refused per item', async () => {
  const space = await batched(open())
  const result = await space.confirm(DAY1_LATER, [answer(B1, 'P9'), answer(B1, 'P1', { kind: 'unknown', tcsFixedCount: 0, tcsNotFixedCount: 0 }),
    answer(B1, 'P2', { tcsFixedCount: 0, tcsNotFixedCount: 0 }), answer(B1, 'P3')])
  expect(result).toMatchObject({ exitCode: 0, operation: 'confirm' })
  expect(result.saved.map(item => [item.itemNo, item.number, item.revision])).toEqual([['P2', 202, 1], ['P3', 201, 1]])
  expect(result.refused).toEqual([{ batchId: B1, itemNo: 'P9', number: null, code: 'UNKNOWN_ITEM' },
    { batchId: B1, itemNo: 'P1', number: 206, code: 'KIND_REQUIRED' }])
  const view = await space.prTags(DAY1_LATER)
  expect([206, 202, 201].map(number => tagOf(view, number).confirmation.state)).toEqual(['none', 'confirmed', 'confirmed'])
})

test('T13-02 review NB1 two different unknown items are each refused; the valid item beside them is saved', async () => {
  const space = await batched(open())
  const result = await space.confirm(DAY1_LATER, [answer(B1, 'P9'), answer(B1, 'P3'), answer(B1, 'P10')])
  expect(result).toMatchObject({ exitCode: 0, operation: 'confirm' })
  expect(result.saved.map(item => [item.itemNo, item.number])).toEqual([['P3', 201]])
  expect(result.refused).toEqual([{ batchId: B1, itemNo: 'P9', number: null, code: 'UNKNOWN_ITEM' },
    { batchId: B1, itemNo: 'P10', number: null, code: 'UNKNOWN_ITEM' }])
})

test('T13-02 R7 a null LOC is confirmed as missing and the owner can set it with `loc`', async () => {
  const space = open()
  await space.collectPrs(DAY1, [PRS.noLineCounts], [DETAILS.noLineCounts])
  const batch = await space.batch(DAY1_BATCH)
  expect(batch.lines[1]).toBe('P1 #210 fix/no-line-counts · ai-fix (results-block) · assisted: no · fixed 2 / not fixed 1 · LOC – (+–/−–)')
  expect((await space.confirm(DAY1_LATER, [answer(B1, 'P1')])).saved).toEqual([{ batchId: B1, itemNo: 'P1', number: 210,
    basis: 'accepted-suggestion', revision: 1, replay: false }])
  let tag = tagOf(await space.prTags(DAY1_LATER), 210)
  expect(tag.confirmation.confirmed.loc).toBeNull()
  expect(tag.confirmation.confirmed).not.toHaveProperty('loc', 0)
  expect((await space.prTags(DAY1_LATER)).lines[0]).toMatch(/· confirmed: ai-fix, assisted no, fixed 2 \/ not fixed 1, LOC – \(accepted-suggestion, r1\)$/)
  const set = await space.confirm(DAY1_LATER, [answer(B1, 'P1', { loc: 250 })])
  expect(set.saved).toEqual([{ batchId: B1, itemNo: 'P1', number: 210, basis: 'owner-corrected', revision: 2, replay: false }])
  tag = tagOf(await space.prTags(DAY1_LATER), 210)
  expect(tag.confirmation.confirmed).toMatchObject({ loc: 250, tcsFixedCount: 2, tcsNotFixedCount: 1 })
})

test('T13-02 blank counts are confirmed only from explicit values, as owner-corrected, without TC lists', async () => {
  const space = await batched(open())
  const result = await space.confirm(DAY1_LATER, [answer(B1, 'P2', { tcsFixedCount: 0, tcsNotFixedCount: 0 }),
    answer(B1, 'P1', { kind: 'other', tcsFixedCount: 0, tcsNotFixedCount: 0 })])
  expect(result.refused).toEqual([])
  expect(result.saved.map(item => [item.number, item.basis])).toEqual([[202, 'owner-corrected'], [206, 'owner-corrected']])
  const view = await space.prTags(DAY1_LATER)
  expect(tagOf(view, 202).confirmation).toMatchObject({ state: 'confirmed', revision: 1, basis: 'owner-corrected',
    confirmed: { kind: 'new-automation', humanAssisted: false, tcsFixedCount: 0, tcsNotFixedCount: 0, loc: 849 } })
  expect(tagOf(view, 202).confirmation.confirmed).not.toHaveProperty('tcsFixed')
})

test('T13-02 an accepted suggestion keeps its TC lists; corrected counts drop them', async () => {
  const space = await batched(open())
  await space.confirm(DAY1_LATER, [answer(B1, 'P3')])
  let confirmed = tagOf(await space.prTags(DAY1_LATER), 201).confirmation
  expect(confirmed).toMatchObject({ state: 'confirmed', basis: 'accepted-suggestion', reviewer: REVIEWER, sourceRef: SOURCE_REF,
    batchId: B1, itemNo: 'P3', confirmed: { kind: 'ai-fix', humanAssisted: false, tcsFixedCount: 2, tcsNotFixedCount: 1, loc: 269,
      tcsFixed: ['TC00001_01', 'TC00002_02'], tcsNotFixed: [{ id: 'TC00003_03', reason: 'product defect QAC-0002' }] } })
  await space.confirm(DAY1_LATER, [answer(B1, 'P3', { tcsFixedCount: 3 })])
  confirmed = tagOf(await space.prTags(DAY1_LATER), 201).confirmation
  expect(confirmed).toMatchObject({ revision: 2, basis: 'owner-corrected', confirmed: { tcsFixedCount: 3, tcsNotFixedCount: 1 } })
  expect(confirmed.confirmed).not.toHaveProperty('tcsFixed')
  expect(confirmed.confirmed).not.toHaveProperty('tcsNotFixed')
})

test('T13-02 values equal to the shown ones are still an accepted suggestion', async () => {
  const space = await batched(open())
  const result = await space.confirm(DAY1_LATER, [answer(B1, 'P3', { kind: 'ai-fix', humanAssisted: false, loc: 269 })])
  expect(result.saved[0].basis).toBe('accepted-suggestion')
})

test('T13-02 the latest revision wins, history is kept, and an older batch can be answered while its facts hold', async () => {
  const space = await batched(open())
  await space.confirm(DAY1_LATER, [answer(B1, 'P3')])
  await space.collectPrs(DAY2, [PRS.fix, PRS.late], [DETAILS.late])
  await space.batch(DAY2_BATCH)
  const correction = await space.confirm(DAY2_BATCH, [answer(B1, 'P3', { humanAssisted: true, kind: 'new-automation' })])
  expect(correction.saved).toEqual([{ batchId: B1, itemNo: 'P3', number: 201, basis: 'owner-corrected', revision: 2, replay: false }])
  const tag = tagOf(await space.prTags(DAY2_BATCH), 201)
  expect(tag.confirmation).toMatchObject({ state: 'confirmed', revision: 2,
    confirmed: { kind: 'new-automation', humanAssisted: true } })
  expect(tag.confirmation.history.map(entry => entry.confirmed.kind)).toEqual(['ai-fix', 'new-automation'])
})

test('T13-02 replaying the same answer is a no-op, even with another sourceRef or now', async () => {
  const space = await batched(open())
  const first = await space.confirm(DAY1_LATER, [answer(B1, 'P3', { humanAssisted: true })])
  const before = space.storeHash()
  const replay = await space.confirm(DAY1_LATER, [answer(B1, 'P3', { humanAssisted: true })])
  expect(replay.saved).toEqual([{ ...first.saved[0], replay: true }])
  expect(await space.confirm(DAY2_BATCH, [answer(B1, 'P3', { humanAssisted: true })], { sourceRef: 'chat:synthetic-reporter/message-2' }))
    .toMatchObject({ saved: [{ revision: 1, replay: true }] })
  expect(space.storeHash()).toBe(before)
})

test('T13-02 R2 STALE_REVISION when the facts changed after the batch; the PR is re-asked with the earlier answer pre-filled', async () => {
  const space = await batched(open())
  await space.confirm(DAY1_LATER, [answer(B1, 'P3', { humanAssisted: true })])
  const changed = pullDetail(201, { headRef: 'fix/export-oracles-20261020', additions: 231, deletions: 39,
    mergedAt: '2026-10-20T02:00:00Z', body: DETAILS.fix.response.body })
  await space.collectPrs(DAY2, [{ ...PRS.fix, updated_at: '2026-10-21T09:00:00Z' }], [changed])
  expect(await space.confirm(DAY2, [answer(B1, 'P3', { humanAssisted: true })])).toMatchObject({ exitCode: 0, saved: [],
    refused: [{ batchId: B1, itemNo: 'P3', number: 201, code: 'STALE_REVISION' }] })
  let tag = tagOf(await space.prTags(DAY2), 201)
  expect(tag.confirmation).toMatchObject({ state: 'stale', revision: 1 })
  const batch = await space.batch(DAY2_BATCH)
  // #206 and #202 (unanswered on 10-21) carry over first; #201's changed facts are a new question.
  const refix = 'P3 #201 fix/export-oracles-20261020 · ai-fix (earlier answer) · assisted: yes (earlier answer; now suggests no) · ' +
    'fixed 2 / not fixed 1 · LOC 270 (+231/−39) · facts changed'
  expect(batch.lines.slice(0, 4).map(line => line.slice(0, 7))).toEqual(['Batch 2', 'P1 #206', 'P2 #202', 'P3 #201'])
  expect(batch.lines[3]).toBe(refix)
  expect(batch.items[2].firstAskedIn).toBe('2026-10-22-1')
  const reconfirmed = await space.confirm(DAY2_BATCH, [answer('2026-10-22-1', 'P3')])
  // R8: basis is judged against the current suggestion, which says not assisted.
  expect(reconfirmed.saved).toEqual([{ batchId: '2026-10-22-1', itemNo: 'P3', number: 201, basis: 'owner-corrected', revision: 2, replay: false }])
  tag = tagOf(await space.prTags(DAY2_BATCH), 201)
  expect(tag.confirmation).toMatchObject({ state: 'confirmed', confirmed: { humanAssisted: true, loc: 270, tcsFixedCount: 2 } })
})

test('T13-02 R6 owner-corrected counts are pre-filled on a re-ask; suggested counts are not', async () => {
  const space = await batched(open())
  await space.confirm(DAY1_LATER, [answer(B1, 'P3', { tcsFixedCount: 5, tcsNotFixedCount: 0 }),
    answer(B1, 'P2', { tcsFixedCount: 4, tcsNotFixedCount: 0 })])
  const changedFix = pullDetail(201, { headRef: 'fix/export-oracles-20261020', additions: 1, deletions: 1, mergedAt: '2026-10-20T02:00:00Z',
    body: DETAILS.fix.response.body })
  await space.collectPrs(DAY2, [{ ...PRS.fix, updated_at: '2026-10-21T09:00:00Z' }], [changedFix])
  const batch = await space.batch(DAY2_BATCH)
  expect(batch.lines[2]).toMatch(/^P2 #201 .* · fixed 5 \/ not fixed 0 \(earlier answer; block now says 2 \/ 1\) · LOC 2 \(\+1\/−1\) · facts changed$/)
  expect(batch.items[1].shown).not.toHaveProperty('tcsFixed')
})

test('T13-02 R2 a re-read with the same facts digest keeps the confirmation and is not re-asked', async () => {
  const space = await batched(open())
  await space.confirm(DAY1_LATER, [answer(B1, 'P3')])
  await space.collectPrs(DAY2, [{ ...PRS.fix, updated_at: '2026-10-21T09:00:00Z' }], [DETAILS.fix])
  expect(tagOf(await space.prTags(DAY2), 201)).toMatchObject({ revisions: 2, confirmation: { state: 'confirmed' } })
  expect((await space.batch(DAY2_BATCH)).items.map(item => item.number)).not.toContain(201)
  expect(await space.confirm(DAY2, [answer(B1, 'P3', { humanAssisted: true })])).toMatchObject({ refused: [], saved: [{ revision: 2 }] })
})

test('T13-02 R2 a failed re-read does not invalidate a confirmation', async () => {
  const space = await batched(open())
  await space.confirm(DAY1_LATER, [answer(B1, 'P3')])
  await space.collectPrs(DAY2, [{ ...PRS.fix, updated_at: '2026-10-21T09:00:00Z' }], [{ number: 201, error: { status: 502 } }])
  expect(tagOf(await space.prTags(DAY2), 201).confirmation.state).toBe('confirmed')
  expect((await space.batch(DAY2_BATCH)).items.map(item => item.number)).not.toContain(201)
})

test('T13-02 R6 status --views pr-tags shows the confirmed line and marks a stale confirmation', async () => {
  const space = await batched(open())
  await space.confirm(DAY1_LATER, [answer(B1, 'P3')])
  let view = await space.prTags(DAY1_LATER)
  expect(view.lines).toContain(`${FIX_TAG} · confirmed: ai-fix, assisted no, fixed 2 / not fixed 1, LOC 269 (accepted-suggestion, r1)`)
  expect(view.lines).toContain('#202 qa/QAC-0001-grid · new-automation (branch) · assisted: no · fixed – / not fixed – · LOC 849 (+849/−0) · confirmation: none')
  await space.confirm(DAY1_LATER, [answer(B1, 'P3', { humanAssisted: true })])
  const changed = pullDetail(201, { headRef: 'fix/export-oracles-20261020', additions: 231, deletions: 39,
    mergedAt: '2026-10-20T02:00:00Z', body: DETAILS.fix.response.body })
  await space.collectPrs(DAY2, [{ ...PRS.fix, updated_at: '2026-10-21T09:00:00Z' }], [changed])
  view = await space.prTags(DAY3_BATCH)
  expect(view.lines).toContain('#201 fix/export-oracles-20261020 · ai-fix (results-block) · assisted: no · fixed 2 / not fixed 1 · ' +
    'LOC 270 (+231/−39) · confirmed: ai-fix, assisted yes, fixed 2 / not fixed 1, LOC 269 (owner-corrected, r2) · confirmation stale')
})

test('T13-02 replay proof: the same answers twice, then confirm-batch twice, leave the store byte-identical', async () => {
  const space = await batched(open())
  const answers = [answer(B1, 'P1', { kind: 'other', tcsFixedCount: 0, tcsNotFixedCount: 0 }), answer(B1, 'P2'), answer(B1, 'P3', { humanAssisted: true })]
  const first = await space.confirm(DAY1_LATER, answers)
  const afterFirst = space.storeHash()
  const second = await space.confirm(DAY1_LATER, answers)
  expect(space.storeHash()).toBe(afterFirst)
  expect(second.saved).toEqual(first.saved.map(item => ({ ...item, replay: true })))
  expect(second.refused).toEqual(first.refused)
  const batch = await space.batch(DAY2_BATCH)
  const afterBatch = space.storeHash()
  expect(await space.batch(DAY2_BATCH)).toEqual({ ...batch, written: false })
  expect(space.storeHash()).toBe(afterBatch)
})

// --- Review round (13:34) and amendment R8 ---------------------------------------------------------------------
const B2 = '2026-10-22-1'
const recollect = (space, now, title, detailFields = {}) => space.collectPrs(now, [{ ...PRS.fix, title, updated_at: `${now.slice(0, 10)}T01:00:00Z` }],
  [pullDetail(201, { headRef: 'fix/export-oracles-20261020', additions: 230, deletions: 39, mergedAt: '2026-10-20T02:00:00Z',
    body: DETAILS.fix.response.body, ...detailFields })])
const blockOf = (fixed, notFixed = []) => '```ai-qa\n' + JSON.stringify({ schema: 'ai-qa/v1', kind: 'ai-fix', tcsFixed: fixed, tcsNotFixed: notFixed }) + '\n```'
const FOUR_FIXED = ['TC00001_01', 'TC00002_02', 'TC00004_04', 'TC00005_05']
const fixQuestion = batch => batch.items.find(item => item.number === 201)

test('T13-02 review B1a an interrupted confirm (record saved, index not) is repaired by its replay', async () => {
  const space = await batched(open())
  const INDEX = 'qp-index-pr-confirmations.json'
  await space.confirm(DAY1_LATER, [answer(B1, 'P3')])
  rmSync(join(space.store, INDEX))
  const replay = await space.confirm(DAY1_LATER, [answer(B1, 'P3')])
  expect(replay.saved).toEqual([{ batchId: B1, itemNo: 'P3', number: 201, basis: 'accepted-suggestion', revision: 1, replay: true }])
  expect(JSON.parse(space.storeBytes()[INDEX] ?? 'null')?.history.at(-1).snapshot.entries).toHaveLength(1)
  const before = space.storeHash()
  await space.confirm(DAY1_LATER, [answer(B1, 'P3')])
  expect(space.storeHash()).toBe(before)
})

test('T13-02 review B2/M8 a re-confirm after a title-only facts change with identical values is a new revision, not a replay', async () => {
  const space = await batched(open())
  await space.confirm(DAY1_LATER, [answer(B1, 'P3')])
  await recollect(space, DAY2, 'QAC-569; stabilize export oracles again')
  expect(tagOf(await space.prTags(DAY2), 201).confirmation.state).toBe('stale')
  const batch = await space.batch(DAY2_BATCH)
  const result = await space.confirm(DAY2_BATCH, [answer(B2, fixQuestion(batch).itemNo)])
  expect(result.saved).toEqual([{ batchId: B2, itemNo: fixQuestion(batch).itemNo, number: 201, basis: 'accepted-suggestion', revision: 2, replay: false }])
  expect(tagOf(await space.prTags(DAY2_BATCH), 201).confirmation).toMatchObject({ state: 'confirmed', revision: 2 })
})

test('T13-02 review B2/M35/M36 answers A, then B, then A again: the latest answer wins as a third revision', async () => {
  const space = await batched(open())
  const assisted = answer(B1, 'P3', { humanAssisted: true })
  await space.confirm(DAY1_LATER, [assisted])
  await space.confirm(DAY1_LATER, [answer(B1, 'P3')])
  const again = await space.confirm(DAY1_LATER, [assisted])
  expect(again.saved).toEqual([{ batchId: B1, itemNo: 'P3', number: 201, basis: 'owner-corrected', revision: 3, replay: false }])
  const tag = tagOf(await space.prTags(DAY1_LATER), 201)
  expect(tag.confirmation).toMatchObject({ revision: 3, confirmed: { humanAssisted: true } })
  expect(tag.confirmation.history.map(entry => entry.confirmed.humanAssisted)).toEqual([true, false, true])
})

test('T13-02 review B2/M42 + R8 a re-ask pre-fills the earlier kind and names what the suggestion now says', async () => {
  const space = await batched(open())
  await space.confirm(DAY1_LATER, [answer(B1, 'P3', { kind: 'new-automation' })])
  await recollect(space, DAY2, PRS.fix.title, { additions: 231 })
  const line = (await space.batch(DAY2_BATCH)).lines.find(text => text.includes('#201'))
  expect(line).toContain(' · new-automation (earlier answer; now suggests ai-fix) · assisted: no (earlier answer) · fixed 2 / not fixed 1 · LOC 270')
  expect(line).toMatch(/ · facts changed$/)
})

test('T13-02 R8 counts the owner corrected show both values; ok keeps them as owner-corrected', async () => {
  const space = await batched(open())
  await space.confirm(DAY1_LATER, [answer(B1, 'P3', { tcsFixedCount: 3, tcsNotFixedCount: 0 })])
  await recollect(space, DAY2, PRS.fix.title, { body: blockOf(FOUR_FIXED) })
  const batch = await space.batch(DAY2_BATCH)
  const question = fixQuestion(batch)
  expect(batch.lines.find(text => text.includes('#201')))
    .toContain(' · ai-fix (earlier answer) · assisted: no (earlier answer) · fixed 3 / not fixed 0 (earlier answer; block now says 4 / 0) · LOC 269')
  const ok = await space.confirm(DAY2_BATCH, [answer(B2, question.itemNo)])
  expect(ok.saved).toEqual([{ batchId: B2, itemNo: question.itemNo, number: 201, basis: 'owner-corrected', revision: 2, replay: false }])
  const confirmed = tagOf(await space.prTags(DAY2_BATCH), 201).confirmation.confirmed
  expect(confirmed).toMatchObject({ tcsFixedCount: 3, tcsNotFixedCount: 0 })
  expect(confirmed).not.toHaveProperty('tcsFixed')
})

test('T13-02 R9.2 counts the owner corrected, when the new facts have no results block, read `no block now`', async () => {
  const space = await batched(open())
  await space.confirm(DAY1_LATER, [answer(B1, 'P3', { tcsFixedCount: 3, tcsNotFixedCount: 0 })])
  await recollect(space, DAY2, PRS.fix.title, { body: '' })
  const line = (await space.batch(DAY2_BATCH)).lines.find(text => text.includes('#201'))
  expect(line).toContain(' · fixed 3 / not fixed 0 (earlier answer; no block now) · LOC 269')
  expect(line).toMatch(/ · facts changed$/)
})

test('T13-02 R8 taking the block counts on a re-ask is an accepted suggestion and keeps the TC lists', async () => {
  const space = await batched(open())
  await space.confirm(DAY1_LATER, [answer(B1, 'P3', { tcsFixedCount: 3, tcsNotFixedCount: 0 })])
  await recollect(space, DAY2, PRS.fix.title, { body: blockOf(FOUR_FIXED) })
  const question = fixQuestion(await space.batch(DAY2_BATCH))
  const taken = await space.confirm(DAY2_BATCH, [answer(B2, question.itemNo, { tcsFixedCount: 4, tcsNotFixedCount: 0 })])
  expect(taken.saved).toEqual([{ batchId: B2, itemNo: question.itemNo, number: 201, basis: 'accepted-suggestion', revision: 2, replay: false }])
  expect(tagOf(await space.prTags(DAY2_BATCH), 201).confirmation.confirmed).toMatchObject({ tcsFixedCount: 4, tcsNotFixedCount: 0,
    tcsFixed: FOUR_FIXED, tcsNotFixed: [] })
})

test('T13-02 review N2 STALE_REVISION takes precedence over KIND_REQUIRED', async () => {
  const space = await batched(open())
  await space.collectPrs(DAY2, [{ ...PRS.helpers, updated_at: '2026-10-21T09:00:00Z' }],
    [pullDetail(206, { headRef: 'docs/helpers', additions: 5, deletions: 1, mergedAt: '2026-10-20T02:00:00Z', body: '' })])
  expect((await space.confirm(DAY2, [answer(B1, 'P1')])).refused).toEqual([{ batchId: B1, itemNo: 'P1', number: 206, code: 'STALE_REVISION' }])
})

test('T13-02 review N1/N2/N3/N4 more whole-request refusals: counts beyond a sane cap, a bad batchId, one PR answered twice, an unsafe sourceRef', async () => {
  const space = await batched(open())
  await space.batch(DAY2_BATCH)
  const before = space.storeHash()
  const refusedWhole = { exitCode: 1, error: 'INVALID_REQUEST', save: { status: 'not-saved' } }
  for (const loc of [1e20, Number.MAX_SAFE_INTEGER + 2, 10_000_001]) {
    expect(await space.confirm(DAY2_BATCH, [answer(B1, 'P3', { loc })]), String(loc)).toMatchObject(refusedWhole)
  }
  for (const batchId of ['bad/../1', '2026-10-21-01', 'qp-batch-2026-10-21-1', '2026-10-21-0']) {
    expect(await space.confirm(DAY2_BATCH, [answer(batchId, 'P1')]), batchId).toMatchObject(refusedWhole)
  }
  // #201 is P3 in both batches.
  expect(await space.confirm(DAY2_BATCH, [answer(B1, 'P3'), answer(B2, 'P3')])).toMatchObject(refusedWhole)
  for (const sourceRef of ['chat:synthetic-thread token=abc123def456', 'https://user:pw@chat.example/1', 'x'.repeat(201), 'chat:a\nb']) {
    expect(await space.confirm(DAY2_BATCH, [answer(B1, 'P3')], { sourceRef }), sourceRef.slice(0, 30)).toMatchObject(refusedWhole)
  }
  expect(space.storeHash()).toBe(before)
  expect((await space.confirm(DAY2_BATCH, [answer(B1, 'P3', { loc: 10_000_000 })])).saved).toHaveLength(1)
})
