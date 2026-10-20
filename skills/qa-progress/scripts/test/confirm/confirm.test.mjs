import { afterEach, expect, test } from 'vitest'
import { DAY1, DAY1_BATCH, DAY1_LATER, DAY2, DAY2_BATCH, DAY3_BATCH, DETAILS, PRS, REPORTER, REVIEWER, SOURCE_REF, answer,
  confirmSpace } from './fixtures/confirm-space.mjs'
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
  const refix = 'P3 #201 fix/export-oracles-20261020 · ai-fix (earlier answer) · assisted: yes · fixed 2 / not fixed 1 · LOC 270 (+231/−39) · facts changed'
  expect(batch.lines.slice(0, 4).map(line => line.slice(0, 7))).toEqual(['Batch 2', 'P1 #206', 'P2 #202', 'P3 #201'])
  expect(batch.lines[3]).toBe(refix)
  expect(batch.items[2].firstAskedIn).toBe('2026-10-22-1')
  const reconfirmed = await space.confirm(DAY2_BATCH, [answer('2026-10-22-1', 'P3')])
  expect(reconfirmed.saved).toEqual([{ batchId: '2026-10-22-1', itemNo: 'P3', number: 201, basis: 'accepted-suggestion', revision: 2, replay: false }])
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
  expect(batch.lines[2]).toMatch(/^P2 #201 .* · fixed 5 \/ not fixed 0 · LOC 2 \(\+1\/−1\) · facts changed$/)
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
