import { expect, it } from 'vitest'
import { createNoProgressSnapshot, snapshotId, validSnapshot } from '../../lib/snapshot/schema.mjs'
import { createReminderSnapshot, validReminderSnapshot } from '../../lib/snapshot/reminder.mjs'
import { LIVE_ACCOUNT_IDS, LIVE_CANDIDATE_ORDER } from '../../lib/owner/liveRoster.mjs'
import { labelProcessorsOf, validLabelProcessors } from '../../lib/snapshot/labelProcessors.mjs'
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

it('validates captured identity without consulting current roster account mappings or names', () => {
  const snapshot = createNoProgressSnapshot({ projection: projection() })
  const captured = [
    { accountId: 'historical-account', displayName: 'retiredqe', labels: ['RetiredQE_Q1', 'retiredqe_q4'] },
    { accountId: 'former-yaolli-account', displayName: 'yaolli', labels: ['yaoli_Q2', 'YAOLLI_q3'] },
  ]
  const updated = resign({ ...snapshot, rows: snapshot.rows.map((item) => ({ ...item, labelProcessors: captured })) })
  expect(validSnapshot(updated)).toBe(true)
  expect(createNoProgressSnapshot({ projection: projection([row('BCVE-1', { labels: ['retiredqe_Q1'] })]) })
    .rows[0].labelProcessors).toEqual([])
})

it.each([
  { accountId: '', displayName: 'yatong', labels: ['yatong_Q3'] },
  { accountId: ' \t ', displayName: 'yatong', labels: ['yatong_Q3'] },
  { accountId: 'account\n', displayName: 'yatong', labels: ['yatong_Q3'] },
  { accountId: 'account\u0000id', displayName: 'yatong', labels: ['yatong_Q3'] },
  { accountId: 'account\u200bid', displayName: 'yatong', labels: ['yatong_Q3'] },
  { accountId: 'account', displayName: '', labels: ['yatong_Q3'] },
  { accountId: 'account', displayName: 'Yatong', labels: ['yatong_Q3'] },
  { accountId: 'account', displayName: 'yatong\n', labels: ['yatong_Q3'] },
  { accountId: 'account', displayName: 'yaoli', labels: ['yaoli_Q3'] },
  { accountId: 'account', displayName: 'yatong', labels: ['yatong_Q3\n'] },
  { accountId: 'account', displayName: 'yatong', labels: ['prefix_yatong_Q3'] },
  { accountId: 'account', displayName: 'yatong', labels: ['yatong_Q3_suffix'] },
  { accountId: 'account', displayName: 'yatong', labels: ['yatong_Q0'] },
  { accountId: 'account', displayName: 'yatong', labels: ['yatong_Q5'] },
  { accountId: 'account', displayName: 'yatong', labels: ['yatong_Q30'] },
  { accountId: 'account', displayName: 'yatong', labels: [null] },
])('rejects intrinsically invalid captured identity: %j', (person) => {
  const snapshot = createNoProgressSnapshot({ projection: projection() })
  expect(validSnapshot(resign({ ...snapshot,
    rows: snapshot.rows.map((item) => ({ ...item, labelProcessors: [person] })) }))).toBe(false)
})

it('rejects extra object and array fields, sparse entries and non-object identities', () => {
  const person = { accountId: 'historical-account', displayName: 'retiredqe', labels: ['retiredqe_Q1'] }
  const extraLabels = Object.assign(['retiredqe_Q1'], { extra: true })
  const extraProcessors = Object.assign([person], { extra: true })
  const hidden = Object.defineProperty({ ...person }, 'hidden', { value: true })
  const symbolic = { ...person, [Symbol('extra')]: true }
  for (const metadata of [extraProcessors, [hidden], [symbolic], [null], [42], ['retiredqe'],
    [{ ...person, labels: extraLabels }], [{ ...person, labels: [,'retiredqe_Q1'] }]]) {
    expect(validLabelProcessors(metadata)).toBe(false)
  }
})

it('rejects control characters and trailing newlines during capture as well as retained validation', () => {
  expect(labelProcessorsOf(['yatong_Q3\n', 'yatong_Q3\r', 'yatong_Q3\u0000', 'yaoli_Q2\n'])).toEqual([])
})
