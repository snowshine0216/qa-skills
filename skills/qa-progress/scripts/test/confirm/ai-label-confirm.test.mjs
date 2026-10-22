import { createHash } from 'node:crypto'
import { afterEach, expect, test } from 'vitest'
import { DAY1, DAY1_BATCH, DAY1_LATER, DAY2, DAY2_BATCH, answer, SOURCE_REF, REVIEWER } from './fixtures/confirm-space.mjs'
import { B1, aiLabelConfirmSpace, candidate, packageOf } from './fixtures/ai-label-space.mjs'
import { storedAiLabelIssue } from '../ai-labels/fixtures/ai-label-package.mjs'
import { closedDefect } from '../rtt/fixtures/ai-close-package.mjs'

const spaces = []
afterEach(() => spaces.splice(0).forEach(space => space.cleanup()))
const open = () => { const space = aiLabelConfirmSpace(); spaces.push(space); return space }
const batched = async space => {
  await space.collectAiLabels(DAY1, packageOf([candidate()]))
  await space.batch(DAY1_BATCH)
  return space
}

test('T13-11 a D answer stores canonical short labels and returns the exact hash-bound Jira Bot write; replay returns it unchanged', async () => {
  const space = await batched(open())
  const result = await space.confirm(DAY1_LATER, [answer(B1, 'D1', { labels: ['AI-Filed', 'DISCOVERED'] })])
  expect(result).toMatchObject({ exitCode: 0, refused: [], saved: [{ issueKey: 'SYN-101', labels: ['discovered', 'filed'],
    basis: 'owner-answer', revision: 1, replay: false }] })
  const record = await space.confirmation('SYN-101')
  const issue = await storedAiLabelIssue(space, 'SYN-101')
  const confirmationId = `${record.id}:r1`
  const sha256 = createHash('sha256').update(`{"addLabels":["ai-discovered","ai-filed"],"confirmationId":"${confirmationId}","issueKey":"SYN-101"}`).digest('hex')
  expect(record).toMatchObject({ kind: 'qa-progress-ai-label-confirmation', snapshot: { schema: 'qa-progress/v1',
    issueKey: 'SYN-101', batchId: B1, itemNo: 'D1', candidateRevision: issue.revisionId, factsDigest: issue.snapshot.factsDigest,
    labels: ['discovered', 'filed'], labelWrite: { labels: ['ai-discovered', 'ai-filed'], sha256 },
    basis: 'owner-answer', sourceRef: SOURCE_REF, reviewer: REVIEWER } })
  expect(result.labelWrites).toEqual([{ issueKey: 'SYN-101', addLabels: ['ai-discovered', 'ai-filed'], confirmationId,
    batchId: B1, itemNo: 'D1', sourceRef: SOURCE_REF, sha256 }])
  const before = space.storeHash()
  const replay = await space.confirm(DAY2, [answer(B1, 'D1', { labels: ['filed', 'ai-discovered'] })],
    { sourceRef: 'chat:synthetic-reporter/message-2' })
  expect(replay).toMatchObject({ saved: [{ revision: 1, replay: true }], labelWrites: result.labelWrites })
  expect(space.storeHash()).toBe(before)
})

test('T13-11 a corrected D answer hashes its actual revision-two confirmation id', async () => {
  const space = await batched(open())
  await space.confirm(DAY1_LATER, [answer(B1, 'D1', { labels: ['discovered'] })])

  const correction = await space.confirm(DAY2, [answer(B1, 'D1', { labels: ['filed'] })])
  const record = await space.confirmation('SYN-101')
  const confirmationId = `${record.id}:r2`
  const expectedSha256 = createHash('sha256').update(
    `{"addLabels":["ai-filed"],"confirmationId":"${confirmationId}","issueKey":"SYN-101"}`,
  ).digest('hex')

  expect(correction).toMatchObject({ saved: [{ revision: 2, replay: false }], labelWrites: [{
    issueKey: 'SYN-101', addLabels: ['ai-filed'], confirmationId, sha256: expectedSha256,
  }] })
  expect(record.snapshot.labelWrite).toEqual({ labels: ['ai-filed'], sha256: expectedSha256 })
})

test('T13-11 bad, forbidden, duplicate and missing D labels are refused per item while valid answers save', async () => {
  const space = open()
  const cases = [
    [['fix-confirmation'], 'LABEL_NOT_ALLOWED'], [['ai-fix-confirmation'], 'LABEL_NOT_ALLOWED'],
    [['escaped'], 'LABEL_NOT_ALLOWED'], [['AI-Escaped'], 'LABEL_NOT_ALLOWED'], [['unknown'], 'UNKNOWN_LABEL'],
    [['discovered', 'AI-Discovered'], 'DUPLICATE_LABEL'], [['none', 'filed'], 'LABEL_NOT_ALLOWED'],
    [undefined, 'LABELS_REQUIRED'], [['filed', 'assisted', 'discovered'], null], [['none'], null], [[], null],
  ]
  await space.collectAiLabels(DAY1, packageOf(cases.map((_, index) => candidate(`SYN-${101 + index}`))))
  await space.batch(DAY1_BATCH)
  const answers = cases.map(([labels], index) => answer(B1, `D${index + 1}`, labels === undefined ? {} : { labels }))
  const result = await space.confirm(DAY1_LATER, [...answers, answer(B1, 'D99', { labels: [] })])
  expect(result).toMatchObject({ exitCode: 0 })
  expect(result.refused.map(({ itemNo, issueKey, code }) => [itemNo, issueKey, code])).toEqual([
    ...cases.flatMap(([, code], index) => code ? [[`D${index + 1}`, `SYN-${101 + index}`, code]] : []),
    ['D99', null, 'UNKNOWN_ITEM']])
  expect(result.saved.map(({ itemNo, labels }) => [itemNo, labels])).toEqual([
    ['D9', ['discovered', 'filed', 'assisted']], ['D10', []], ['D11', []]])
  expect(result.labelWrites).toHaveLength(1)
  expect((await space.confirmation('SYN-110')).snapshot).toMatchObject({ labels: [], labelWrite: null, basis: 'owner-answer' })
})

test('T13-11 ok all defaults new D items to none; omitted exceptions carry over; pre-filled answers are re-bound', async () => {
  const space = open()
  await space.collectAiLabels(DAY1, packageOf([candidate(), candidate('SYN-102')]))
  await space.batch(DAY1_BATCH)
  const ok = await space.confirm(DAY1_LATER, [answer(B1, 'D1')], { okAll: true })
  expect(ok).toMatchObject({ refused: [], saved: [{ labels: [], basis: 'ok-all-none', revision: 1 }], labelWrites: [] })
  expect((await space.confirmation('SYN-101')).snapshot).toMatchObject({ labels: [], labelWrite: null, basis: 'ok-all-none' })
  await space.collectAiLabels(DAY2, packageOf([candidate('SYN-101', { issuetype: 'Story' }), candidate('SYN-102')]))
  const next = await space.batch(DAY2_BATCH)
  expect(next.items.map(({ itemNo, issueKey }) => [itemNo, issueKey])).toEqual([['D1', 'SYN-102'], ['D2', 'SYN-101']])
  expect(next.carriedOver).toEqual(['D1'])
  const kept = await space.confirm(DAY2_BATCH, [answer('2026-10-22-1', 'D2')], { okAll: true })
  expect(kept).toMatchObject({ refused: [], saved: [{ labels: [], basis: 'owner-answer', revision: 2, replay: false }], labelWrites: [] })
  expect((await space.confirmation('SYN-101')).snapshot.factsDigest).toBe(next.items[1].factsDigest)
})

test('T13-11 one issue can answer both the R and D questions in the same reply', async () => {
  const space = await batched(open())
  await space.collectCloses(DAY1, [closedDefect(98101, 'SYN-101', { resolved: '2026-10-20T08:00:00.000+0800' })])
  const batch = await space.batch(DAY1_LATER)
  expect(batch.batchId).toBe('2026-10-21-2')
  const result = await space.confirm(DAY1_LATER, [answer(batch.batchId, 'R1'), answer(batch.batchId, 'D1', { labels: ['discovered'] })])
  expect(result).toMatchObject({ exitCode: 0, refused: [], saved: [{ itemNo: 'R1', aiClose: true },
    { itemNo: 'D1', labels: ['discovered'] }] })
})

test.each([[['ai-none'], 'UNKNOWN_LABEL'], [['none', 'NONE'], 'DUPLICATE_LABEL']])(
  'T13-11 D labels %j refuse with %s', async (labels, code) => {
    const space = await batched(open())
    const before = space.storeHash()
    expect(await space.confirm(DAY1_LATER, [answer(B1, 'D1', { labels })])).toMatchObject({
      saved: [], refused: [{ itemNo: 'D1', code }], labelWrites: [] })
    expect(space.storeHash()).toBe(before)
  })
