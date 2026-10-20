import { afterEach, expect, test } from 'vitest'
import { DAY1, DAY1_BATCH, DAY1_LATER, DAY2, DAY2_BATCH, DAY3, DAY3_BATCH, FIRST_ITEMS, FIRST_PULLS, answer } from '../confirm/fixtures/confirm-space.mjs'
import { OCT20_CLOSES, aiClosePackage, aiCloseSpace, closedDefect, labelled, storedCandidate, storedConfirmation } from './fixtures/ai-close-package.mjs'

// T13-03 (spec (c)/(d), amendment R10): confirm-batch asks about AI-close candidates as R items, shows each newly
// labelled close once as a counted R item, and confirm saves `aiClose: true|false`.
const spaces = []
afterEach(() => spaces.splice(0).forEach(space => space.cleanup()))
const open = () => { const space = aiCloseSpace(); spaces.push(space); return space }

const LABELLED = labelled(92001, 'SYN-201', { resolved: '2026-10-20T09:10:00.000+0800' })
const R_LINES = {
  syn104: 'SYN-104 Done (Fixed) 10-20 08:50 · label: no · AI close?',
  syn103: 'SYN-103 Done (Fixed) 10-20 08:45 · label: no · AI close?',
  syn102: 'SYN-102 Done (Fixed) 10-20 08:40 · label: no · AI close?',
  syn101: 'SYN-101 Done (Not Reproducible) 10-20 08:32 · label: no · AI close?',
  syn201: 'SYN-201 Done (Fixed) 10-20 09:10 · label: yes · counted',
}
const DAY2_BOUND = '2026-10-18 19:00'
const DAY3_BOUND = '2026-10-19 19:00'
const stateOf = async (space, key, asOf = DAY3_BATCH) =>
  (await space.aiStatus(asOf))['ai-closes'].rows.find(row => row.issueKey === key)

test('T13-03 a retained 10-20 package (four synthetic keys, no label) puts four R items in the first batch', async () => {
  const space = open()
  await space.collectAiCloses(DAY1, aiClosePackage({ candidates: OCT20_CLOSES }))
  const batch = await space.batch(DAY1_BATCH)
  expect(batch).toMatchObject({ exitCode: 0, batchId: '2026-10-21-1', written: true, carriedOver: [] })
  expect(batch.lines).toEqual(['Batch 2026-10-21-1', `R1 ${R_LINES.syn104}`, `R2 ${R_LINES.syn103}`, `R3 ${R_LINES.syn102}`,
    `R4 ${R_LINES.syn101}`])
  expect(batch.items.map(item => [item.itemNo, item.subject, item.ref, item.counted])).toEqual([
    ['R1', 'ai-close', 'SYN-104', false], ['R2', 'ai-close', 'SYN-103', false], ['R3', 'ai-close', 'SYN-102', false],
    ['R4', 'ai-close', 'SYN-101', false]])
  expect(batch.items[0]).toMatchObject({ issueKey: 'SYN-104', signal: 'miss-scan', hasLabel: false, status: 'Done', resolution: 'Fixed',
    resolvedAt: '2026-10-20T08:50:00+08:00', candidateRevision: expect.stringMatching(/^[0-9a-f]{64}$/), firstAskedIn: '2026-10-21-1' })
})

test('T13-03 P and R items are numbered separately; PR lines come first, then candidates, then newly labelled closes', async () => {
  const space = open()
  await space.collectPrs(DAY1, FIRST_ITEMS, FIRST_PULLS)
  await space.collectAiCloses(DAY1, aiClosePackage({ labelledIssues: [LABELLED], candidates: OCT20_CLOSES.slice(0, 2) }))
  const batch = await space.batch(DAY1_BATCH)
  expect(batch.lines.filter(line => /^[PR]\d/.test(line)).map(line => line.split(' ').slice(0, 2).join(' '))).toEqual([
    'P1 #206', 'P2 #202', 'P3 #201', 'R1 SYN-102', 'R2 SYN-101', 'R3 SYN-201'])
  expect(batch.lines).toContain(`R3 ${R_LINES.syn201}`)
  expect(batch.lines.at(-1)).toBe('unread: #208 (detail unavailable, HTTP 404)')
})

test('T13-03 candidate answers: {} and yes save aiClose true (accepted-suggestion), no saves false (owner-corrected); replay is a no-op', async () => {
  const space = open()
  await space.collectAiCloses(DAY1, aiClosePackage({ candidates: OCT20_CLOSES }))
  await space.batch(DAY1_BATCH)
  const saved = await space.confirm(DAY1_LATER, [answer('2026-10-21-1', 'R1'), answer('2026-10-21-1', 'R2', { aiClose: true }),
    answer('2026-10-21-1', 'R3', { aiClose: false })])
  expect(saved).toMatchObject({ exitCode: 0, refused: [] })
  expect(saved.saved).toEqual([
    { batchId: '2026-10-21-1', itemNo: 'R1', issueKey: 'SYN-104', aiClose: true, basis: 'accepted-suggestion', revision: 1, replay: false },
    { batchId: '2026-10-21-1', itemNo: 'R2', issueKey: 'SYN-103', aiClose: true, basis: 'accepted-suggestion', revision: 1, replay: false },
    { batchId: '2026-10-21-1', itemNo: 'R3', issueKey: 'SYN-102', aiClose: false, basis: 'owner-corrected', revision: 1, replay: false }])
  const before = space.storeHash()
  const again = await space.confirm(DAY2, [answer('2026-10-21-1', 'R1', { aiClose: true })], { sourceRef: 'chat:synthetic-reporter/message-2' })
  expect(again.saved[0]).toMatchObject({ replay: true, revision: 1 })
  expect(space.storeHash()).toBe(before)
  expect((await space.aiStatus(DAY2))['ai-closes'].rows.map(row => [row.issueKey, row.state, row.batchId, row.itemNo])).toEqual([
    ['SYN-104', 'yes', '2026-10-21-1', 'R1'], ['SYN-103', 'yes', '2026-10-21-1', 'R2'], ['SYN-102', 'no', '2026-10-21-1', 'R3'],
    ['SYN-101', 'unanswered', '2026-10-21-1', 'R4']])
})

test('T13-03 R10 a labelled close counts without confirmation, appears once as a counted R item, and `Rn no` overrules it', async () => {
  const space = open()
  await space.collectAiCloses(DAY1, aiClosePackage({ labelledIssues: [LABELLED], candidates: [OCT20_CLOSES[3]] }))
  const first = await space.batch(DAY1_BATCH)
  expect(first.lines).toEqual(['Batch 2026-10-21-1', `R1 ${R_LINES.syn104}`, `R2 ${R_LINES.syn201}`])
  expect(first.items[1]).toMatchObject({ itemNo: 'R2', counted: true, signal: 'label', hasLabel: true })
  expect(await stateOf(space, 'SYN-201', DAY1_LATER)).toMatchObject({ state: 'counted-by-label' })
  // yes, ok and {} on a labelled item save nothing.
  const before = space.storeHash()
  const noop = await space.confirm(DAY1_LATER, [answer('2026-10-21-1', 'R2', { aiClose: true })])
  expect(noop).toMatchObject({ exitCode: 0, refused: [],
    saved: [{ batchId: '2026-10-21-1', itemNo: 'R2', issueKey: 'SYN-201', aiClose: true, basis: 'counted-by-label', revision: 0, replay: true }] })
  expect((await space.confirm(DAY1_LATER, [answer('2026-10-21-1', 'R2')])).saved[0]).toMatchObject({ revision: 0, replay: true })
  expect(space.storeHash()).toBe(before)
  // Never carried over: the next day's batch does not show it again.
  await space.collectAiCloses(DAY2, aiClosePackage({ labelledIssues: [LABELLED], candidatesAfter: DAY2_BOUND }))
  const second = await space.batch(DAY2_BATCH)
  expect(second.lines).toEqual(['Batch 2026-10-22-1', `R1 ${R_LINES.syn104} (from 10-21)`])
  // A later correction against the batch that showed it.
  const overruled = await space.confirm(DAY3, [answer('2026-10-21-1', 'R2', { aiClose: false })])
  expect(overruled.saved).toEqual([{ batchId: '2026-10-21-1', itemNo: 'R2', issueKey: 'SYN-201', aiClose: false,
    basis: 'owner-corrected', revision: 1, replay: false }])
  expect(await stateOf(space, 'SYN-201')).toMatchObject({ state: 'no', batchId: '2026-10-21-1', itemNo: 'R2' })
})

test('T13-03 R10 unanswered candidates carry over first (oldest batch first), then new candidates, then newly labelled', async () => {
  const space = open()
  await space.collectAiCloses(DAY1, aiClosePackage({ candidates: [OCT20_CLOSES[0]] }))
  await space.batch(DAY1_BATCH)
  await space.collectAiCloses(DAY2, aiClosePackage({ candidatesAfter: DAY2_BOUND, candidates: [OCT20_CLOSES[1]] }))
  await space.batch(DAY2_BATCH)
  const late = closedDefect(91009, 'SYN-109', { resolved: '2026-10-22T10:00:00.000+0800' })
  await space.collectAiCloses(DAY3, aiClosePackage({ labelledIssues: [LABELLED], candidatesAfter: DAY3_BOUND, candidates: [late] }))
  const third = await space.batch(DAY3_BATCH)
  expect(third.lines).toEqual(['Batch 2026-10-23-1', `R1 ${R_LINES.syn101} (from 10-21)`, `R2 ${R_LINES.syn102} (from 10-22)`,
    'R3 SYN-109 Done (Fixed) 10-22 10:00 · label: no · AI close?', `R4 ${R_LINES.syn201}`])
  expect(third.carriedOver).toEqual(['R1', 'R2'])
  // The view names the latest batch item that showed each issue.
  expect(await stateOf(space, 'SYN-101', DAY3_BATCH)).toMatchObject({ state: 'unanswered', batchId: '2026-10-23-1', itemNo: 'R1' })
})

test('T13-03 R10 a same-day rerun returns the batch that showed a labelled close and writes nothing', async () => {
  const space = open()
  await space.collectAiCloses(DAY1, aiClosePackage({ labelledIssues: [LABELLED], candidates: [OCT20_CLOSES[0]] }))
  const first = await space.batch(DAY1_BATCH)
  const before = space.storeHash()
  expect(await space.batch(DAY1_LATER)).toMatchObject({ batchId: '2026-10-21-1', written: false, lines: first.lines })
  expect(space.storeHash()).toBe(before)
  await space.confirm(DAY1_LATER, [answer('2026-10-21-1', 'R1')])
  expect(await space.batch(DAY1_LATER)).toMatchObject({ batchId: null, written: false, lines: ['Nothing to confirm'] })
})

test('T13-03 R10 STALE_REVISION when a candidate changed after the batch; it is re-asked with its new facts', async () => {
  const space = open()
  await space.collectAiCloses(DAY1, aiClosePackage({ candidates: [OCT20_CLOSES[1]] }))
  await space.batch(DAY1_BATCH)
  const reresolved = closedDefect(91002, 'SYN-102', { resolved: '2026-10-21T08:00:00.000+0800', resolution: 'Duplicate' })
  await space.collectAiCloses(DAY2, aiClosePackage({ candidatesAfter: DAY2_BOUND, candidates: [reresolved] }))
  const refused = await space.confirm(DAY2, [answer('2026-10-21-1', 'R1')])
  expect(refused).toMatchObject({ exitCode: 0, saved: [], refused: [{ batchId: '2026-10-21-1', itemNo: 'R1', issueKey: 'SYN-102', code: 'STALE_REVISION' }] })
  const second = await space.batch(DAY2_BATCH)
  expect(second.lines).toEqual(['Batch 2026-10-22-1', 'R1 SYN-102 Done (Duplicate) 10-21 08:00 · label: no · AI close?'])
})

test('T13-03 review NB1 a status change alone (same resolution) is a new candidate revision: STALE_REVISION', async () => {
  const space = open()
  await space.collectAiCloses(DAY1, aiClosePackage({ candidates: [OCT20_CLOSES[1]] }))
  await space.batch(DAY1_BATCH)
  const closed = closedDefect(91002, 'SYN-102', { resolved: '2026-10-20T08:40:00.000+0800', status: 'Closed' })
  await space.collectAiCloses(DAY2, aiClosePackage({ candidatesAfter: DAY2_BOUND, candidates: [closed] }))
  expect((await space.confirm(DAY2, [answer('2026-10-21-1', 'R1')])).refused).toEqual([
    { batchId: '2026-10-21-1', itemNo: 'R1', issueKey: 'SYN-102', code: 'STALE_REVISION' }])
})

test('T13-03 R10 an answered candidate is not re-asked, even after it gains the label or changes', async () => {
  const space = open()
  await space.collectAiCloses(DAY1, aiClosePackage({ candidates: [OCT20_CLOSES[0], OCT20_CLOSES[1]] }))
  await space.batch(DAY1_BATCH)
  // R1 = SYN-102 (newer), R2 = SYN-101.
  await space.confirm(DAY1_LATER, [answer('2026-10-21-1', 'R1'), answer('2026-10-21-1', 'R2', { aiClose: false })])
  const gained = labelled(91002, 'SYN-102', { resolved: '2026-10-20T08:40:00.000+0800' })
  const changed = closedDefect(91001, 'SYN-101', { resolved: '2026-10-20T08:32:00.000+0800', resolution: 'Fixed' })
  await space.collectAiCloses(DAY2, aiClosePackage({ labelledIssues: [gained], candidatesAfter: DAY2_BOUND, candidates: [changed] }))
  expect(await space.batch(DAY2_BATCH)).toMatchObject({ batchId: null, lines: ['Nothing to confirm'] })
  expect(await stateOf(space, 'SYN-102', DAY2_BATCH)).toMatchObject({ signal: 'label', state: 'counted-by-label' })
  expect(await stateOf(space, 'SYN-101', DAY2_BATCH)).toMatchObject({ state: 'no' })
})

test('T13-03 confirm refuses whole requests whose values do not fit the item kind', async () => {
  const space = open()
  await space.collectAiCloses(DAY1, aiClosePackage({ candidates: [OCT20_CLOSES[0]] }))
  await space.batch(DAY1_BATCH)
  const before = space.storeHash()
  for (const answers of [[answer('2026-10-21-1', 'R1', { kind: 'ai-fix' })], [answer('2026-10-21-1', 'P1', { aiClose: true })],
    [answer('2026-10-21-1', 'R1', { aiClose: 'yes' })], [answer('2026-10-21-1', 'R0')]]) {
    expect(await space.confirm(DAY1_LATER, answers), JSON.stringify(answers)).toMatchObject({ exitCode: 1, error: 'INVALID_REQUEST' })
  }
  expect(await space.confirm(DAY1_LATER, [answer('2026-10-21-1', 'R1')], { okAll: 'yes' })).toMatchObject({ exitCode: 1, error: 'INVALID_REQUEST' })
  expect((await space.confirm(DAY1_LATER, [answer('2026-10-21-1', 'R7')])).refused).toEqual([
    { batchId: '2026-10-21-1', itemNo: 'R7', issueKey: null, code: 'UNKNOWN_ITEM' }])
  expect(space.storeHash()).toBe(before)
})

// R11 (amends R10 Q2): on a labelled close, only an explicit yes/ok/{} after a saved `no` is recorded.
async function labelledOverruled(space) {
  await space.collectAiCloses(DAY1, aiClosePackage({ labelledIssues: [LABELLED], candidates: [OCT20_CLOSES[3]] }))
  await space.batch(DAY1_BATCH)
  await space.confirm(DAY1_LATER, [answer('2026-10-21-1', 'R2', { aiClose: false })])
}

test('T13-03 R11 a labelled close answered no, then yes, counts again: aiClose true saved as owner-corrected', async () => {
  const space = open()
  await labelledOverruled(space)
  const reversed = await space.confirm(DAY2, [answer('2026-10-21-1', 'R2', { aiClose: true })])
  expect(reversed.saved).toEqual([{ batchId: '2026-10-21-1', itemNo: 'R2', issueKey: 'SYN-201', aiClose: true,
    basis: 'owner-corrected', revision: 2, replay: false }])
  expect(await stateOf(space, 'SYN-201', DAY2)).toMatchObject({ state: 'counted-by-label' })
  const before = space.storeHash()
  expect((await space.confirm(DAY2, [answer('2026-10-21-1', 'R2')])).saved[0]).toMatchObject({ revision: 2, replay: true })
  expect(space.storeHash()).toBe(before)
})

test('T13-03 R11 `{}` after a saved no also reverses it (explicit `Rn ok`)', async () => {
  const space = open()
  await labelledOverruled(space)
  expect((await space.confirm(DAY2, [answer('2026-10-21-1', 'R2')])).saved[0])
    .toMatchObject({ aiClose: true, basis: 'owner-corrected', revision: 2, replay: false })
})

test('T13-03 R11 yes on a labelled close with no earlier answer saves no record', async () => {
  const space = open()
  await space.collectAiCloses(DAY1, aiClosePackage({ labelledIssues: [LABELLED] }))
  await space.batch(DAY1_BATCH)
  const before = space.storeHash()
  expect((await space.confirm(DAY1_LATER, [answer('2026-10-21-1', 'R1', { aiClose: true })])).saved[0])
    .toMatchObject({ issueKey: 'SYN-201', basis: 'counted-by-label', revision: 0, replay: true })
  expect(space.storeHash()).toBe(before)
  expect(await stateOf(space, 'SYN-201', DAY1_LATER)).toMatchObject({ state: 'counted-by-label' })
})

test('T13-03 R11 `ok all` (mapped per the grammar: candidates only) never reverses an earlier no', async () => {
  const space = open()
  await labelledOverruled(space)
  const okAll = await space.confirm(DAY2, [answer('2026-10-21-1', 'R1')])
  expect(okAll.saved.map(saved => saved.issueKey)).toEqual(['SYN-104'])
  expect(await stateOf(space, 'SYN-201', DAY2)).toMatchObject({ state: 'no' })
})

// R12 (review B1): STALE_REVISION only for an unanswered candidate the label does not count. A labelled item, or an
// issue key with an earlier answer, takes the answer and saves it with the current candidateRevision.
const currentRevisionOf = async (space, issueKey) => (await storedCandidate(space, issueKey)).snapshot.candidateRevision

test('T13-03 R12 a labelled close that moved Done->Closed after posting: `R2 no` saves, a later `R2 yes` undoes it', async () => {
  const space = open()
  await space.collectAiCloses(DAY1, aiClosePackage({ labelledIssues: [LABELLED], candidates: [OCT20_CLOSES[3]] }))
  await space.batch(DAY1_BATCH)
  const closed = labelled(92001, 'SYN-201', { resolved: '2026-10-20T09:10:00.000+0800', status: 'Closed' })
  await space.collectAiCloses(DAY2, aiClosePackage({ labelledIssues: [closed], candidatesAfter: DAY2_BOUND }))
  const no = await space.confirm(DAY2, [answer('2026-10-21-1', 'R2', { aiClose: false })])
  expect(no).toMatchObject({ refused: [], saved: [{ issueKey: 'SYN-201', aiClose: false, basis: 'owner-corrected', revision: 1, replay: false }] })
  expect((await storedConfirmation(space, 'SYN-201')).snapshot.candidateRevision).toBe(await currentRevisionOf(space, 'SYN-201'))
  expect((await space.confirm(DAY3, [answer('2026-10-21-1', 'R2', { aiClose: true })])).saved).toMatchObject([
    { issueKey: 'SYN-201', aiClose: true, basis: 'owner-corrected', revision: 2, replay: false }])
  expect(await stateOf(space, 'SYN-201')).toMatchObject({ status: 'Closed', state: 'counted-by-label' })
})

test('T13-03 R12 a yes candidate whose resolution changed: `<batchId> R1 no` saves against the current revision', async () => {
  const space = open()
  await space.collectAiCloses(DAY1, aiClosePackage({ candidates: [OCT20_CLOSES[1]] }))
  await space.batch(DAY1_BATCH)
  await space.confirm(DAY1_LATER, [answer('2026-10-21-1', 'R1')])
  const reresolved = closedDefect(91002, 'SYN-102', { resolved: '2026-10-21T08:00:00.000+0800', resolution: 'Duplicate' })
  await space.collectAiCloses(DAY2, aiClosePackage({ candidatesAfter: DAY2_BOUND, candidates: [reresolved] }))
  const no = await space.confirm(DAY2, [answer('2026-10-21-1', 'R1', { aiClose: false })])
  expect(no).toMatchObject({ refused: [], saved: [{ issueKey: 'SYN-102', aiClose: false, basis: 'owner-corrected', revision: 2, replay: false }] })
  expect((await storedConfirmation(space, 'SYN-102')).snapshot.candidateRevision).toBe(await currentRevisionOf(space, 'SYN-102'))
  expect(await stateOf(space, 'SYN-102')).toMatchObject({ resolution: 'Duplicate', state: 'no' })
})

test('T13-03 R12 an `ok all` request (okAll: true) never turns a saved no into yes, labelled or candidate', async () => {
  const space = open()
  await labelledOverruled(space)
  await space.confirm(DAY1_LATER, [answer('2026-10-21-1', 'R1', { aiClose: false })])
  const before = space.storeHash()
  const okAll = await space.confirm(DAY2, [answer('2026-10-21-1', 'R1'), answer('2026-10-21-1', 'R2')], { okAll: true })
  expect(okAll).toMatchObject({ exitCode: 0, refused: [], saved: [
    { issueKey: 'SYN-104', aiClose: false, basis: 'owner-corrected', revision: 1, replay: true },
    { issueKey: 'SYN-201', aiClose: false, basis: 'owner-corrected', revision: 1, replay: true }] })
  expect(space.storeHash()).toBe(before)
  expect(await stateOf(space, 'SYN-104', DAY2)).toMatchObject({ state: 'no' })
  expect(await stateOf(space, 'SYN-201', DAY2)).toMatchObject({ state: 'no' })
})

test('T13-03 R12 under okAll a counted label item is a no-op and an unanswered candidate saves yes', async () => {
  const space = open()
  await space.collectAiCloses(DAY1, aiClosePackage({ labelledIssues: [LABELLED], candidates: [OCT20_CLOSES[3]] }))
  await space.batch(DAY1_BATCH)
  const okAll = await space.confirm(DAY1_LATER, [answer('2026-10-21-1', 'R1'), answer('2026-10-21-1', 'R2')], { okAll: true })
  expect(okAll.saved).toMatchObject([
    { issueKey: 'SYN-104', aiClose: true, basis: 'accepted-suggestion', revision: 1, replay: false },
    { issueKey: 'SYN-201', aiClose: true, basis: 'counted-by-label', revision: 0, replay: true }])
  expect(await storedConfirmation(space, 'SYN-201')).toBeNull()
})
