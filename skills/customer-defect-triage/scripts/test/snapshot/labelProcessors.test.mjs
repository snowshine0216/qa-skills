import { expect, it } from 'vitest'
import { createNoProgressSnapshot, snapshotId, validSnapshot } from '../../lib/snapshot/schema.mjs'
import { createReminderSnapshot, validReminderSnapshot } from '../../lib/snapshot/reminder.mjs'
import { LIVE_ACCOUNT_IDS, LIVE_CANDIDATE_ORDER } from '../../lib/owner/liveRoster.mjs'
import { projection, row } from './fixtures.mjs'

const resign = ({ id, ...body }) => ({ ...body, id: snapshotId(body) })
const legacy = (snapshot) => resign({ ...snapshot,
  rows: snapshot.rows.map(({ labelProcessors, ...item }) => item) })

it('pins exact known-roster quarter labels once per processor, including alias and live nwang', () => {
  const labels = ['yatong_q3', 'YATONG_Q1', 'yatong_q3', 'yaoli_Q2', 'yaolli_q4',
    'nwang_Q4', 'nwang_q1', 'other_Q3', 'prefix_yatong_Q3', 'yatong_Q30', 'yatong_Q0', 'yatong_Q3_suffix']
  const snapshot = createNoProgressSnapshot({ projection: projection([row('BCVE-1', { labels })]) })
  expect(snapshot.rows[0].labelProcessors).toEqual([
    { accountId: LIVE_ACCOUNT_IDS.yatong, displayName: 'yatong', labels: ['yatong_q3', 'YATONG_Q1'] },
    { accountId: LIVE_ACCOUNT_IDS.yaolli, displayName: 'yaolli', labels: ['yaoli_Q2', 'yaolli_q4'] },
    { accountId: LIVE_ACCOUNT_IDS.nwang, displayName: 'nwang', labels: ['nwang_Q4', 'nwang_q1'] },
  ])
  expect(labels).toHaveLength(12)
  expect(createNoProgressSnapshot({ projection: projection() }).rows[0].labelProcessors).toEqual([])
  expect(validSnapshot(snapshot)).toBe(true)
})

it('keeps seven-field historical hashes and nested reminder snapshots readable', () => {
  const old = legacy(createNoProgressSnapshot({ projection: projection() }))
  const bytes = JSON.stringify(old)
  expect(validSnapshot(old)).toBe(true)
  const reminder = resign({ ...createReminderSnapshot({ projection: projection() }), noProgress: old })
  expect(validReminderSnapshot(reminder)).toBe(true)
  expect(JSON.stringify(old)).toBe(bytes)
})

it.each([
  null, {}, Array(1),
  [{ accountId: LIVE_ACCOUNT_IDS.yatong, displayName: 'yatong', labels: Array(1) }],
  [{ accountId: undefined, displayName: undefined, labels: [undefined] }],
  [{ accountId: 'unknown', displayName: 'Unknown', labels: ['other_Q3'] }],
  [{ accountId: LIVE_ACCOUNT_IDS.yatong, displayName: 'yatong', labels: [] }],
  [{ accountId: LIVE_ACCOUNT_IDS.yatong, displayName: 'yatong', labels: ['yatong_Q3'], secret: true }],
  [{ accountId: LIVE_ACCOUNT_IDS.yatong, displayName: 'yatong', labels: ['yatong_Q3', 'yatong_Q3'] }],
  [{ accountId: LIVE_ACCOUNT_IDS.yatong, displayName: 'yatong', labels: ['xuyin_Q3'] }],
  Array(2).fill({ accountId: LIVE_ACCOUNT_IDS.yatong, displayName: 'yatong', labels: ['yatong_Q3'] }),
])('rejects malformed correctly hashed processor metadata: %j', (labelProcessors) => {
  const snapshot = createNoProgressSnapshot({ projection: projection() })
  const updated = resign({ ...snapshot, rows: snapshot.rows.map((item) => ({ ...item, labelProcessors })) })
  expect(validSnapshot(updated)).toBe(false)
})

it('recognizes all four quarters for every known live roster identity', () => {
  const labels = LIVE_CANDIDATE_ORDER.flatMap((name) => [1, 2, 3, 4].map((quarter) => `${name.toUpperCase()}_q${quarter}`))
  const snapshot = createNoProgressSnapshot({ projection: projection([row('BCVE-1', { labels })]) })
  expect(snapshot.rows[0].labelProcessors.map((person) => person.accountId))
    .toEqual(LIVE_CANDIDATE_ORDER.map((name) => LIVE_ACCOUNT_IDS[name]))
  expect(snapshot.rows[0].labelProcessors.every((person) => person.labels.length === 4)).toBe(true)
})
