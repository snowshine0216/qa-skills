// delivery-feature rows shaped like the real 26.12 read (readers/delivery/features.mjs), with the
// first entries derived by the reader's own firstEntries. Hand-computed expectations live in the tests.
import { firstEntries } from '../../../lib/readers/delivery/transitions.mjs'

const t = (from, to, at) => ({ from, to, at })

export const deliveryRow = (key, { release = '26.12', kind = 'feature', status, transitions, transitionsReason = null, aiTested = false, summary = `Feature ${key}` }) => {
  const facts = {
    key, kind, release, releaseDate: '2026-12-15', summary, status, qaOwner: 'QA One', assignee: 'Dev One',
    transitions, transitionsReason, ...firstEntries(transitions), familyKeys: [key], aiTested,
  }
  return {
    id: `delivery-feature:${release}:${key}`, lane: 'delivery-feature', date: '2026-08-01', project: key.split('-')[0],
    view: null, job: null, model: null, facts, corrections: [], verdictOverride: null,
    source: { kind: `delivery-jira@${release}`, ref: `jira:${key}`, hash: null, readAt: '2026-11-24T08:00:00.000Z' },
  }
}

// BCIN-6386 (ER story, 26.12): real first and last instants; one move back from validation.
export const BCIN_6386 = deliveryRow('BCIN-6386', {
  kind: 'er-story', status: 'Done', aiTested: true,
  transitions: [
    t('To Do', 'In Progress', '2026-11-13T10:33:38.483Z'),
    t('In Progress', 'Ready For Validation', '2026-11-17T10:33:38.483Z'),
    t('Ready For Validation', 'Validation In Progress', '2026-11-18T22:33:38.483Z'),
    t('Validation In Progress', 'In Progress', '2026-11-19T10:33:38.483Z'),
    t('In Progress', 'Ready For Validation', '2026-11-20T10:33:38.483Z'),
    t('Ready For Validation', 'Validation In Progress', '2026-11-21T10:33:38.483Z'),
    t('Validation In Progress', 'Done', '2026-11-24T06:09:20.818Z'),
  ],
})

const full = (key, ip, rfv, vip, done, end = 'Done', extra = {}) => deliveryRow(key, {
  status: end, ...extra,
  transitions: [
    t('To Do', 'In Progress', ip), t('In Progress', 'Ready For Validation', rfv),
    t('Ready For Validation', 'Validation In Progress', vip), t('Validation In Progress', end, done),
  ],
})

// delivery-defect rows shaped like the reader's (readers/delivery/defects.mjs).
export const defectRow = (featureKey, key, { release = '26.12', created, resolution = null, resolutiondate = null, status = 'Done', regression = null, joinedBy = 'link' }) => ({
  id: `delivery-defect:${release}:${featureKey}:${key}`, lane: 'delivery-defect', date: created.slice(0, 10), project: key.split('-')[0],
  view: null, job: null, model: null, corrections: [], verdictOverride: null,
  facts: { key, featureKey, release, created, resolutiondate, resolution, status, regression, labels: [], affectedCustomers: false, joinedBy, summary: `Defect ${key}`, assignee: 'Dev One' },
  source: { kind: `delivery-jira@${release}`, ref: `jira:${key}`, hash: null, readAt: '2026-11-24T08:00:00.000Z' },
})

// The golden BCIN-6386 defects (frozen 2026-11-24): 6 Done, 8 Will Not Fix, all linked, all
// "Found by new feature testing", created 2026-11-17..20 (before its Done of 2026-11-24).
const DONE_6386 = [10864, 10865, 10866, 10875, 10887, 10936]
const WNF_6386 = [10867, 10868, 10869, 10870, 10886, 10888, 10911, 10935]
export const DEFECTS_6386 = [...DONE_6386, ...WNF_6386].sort((a, b) => a - b).map((n, i) => defectRow('BCIN-6386', `BCIN-${n}`, {
  created: `2026-11-${17 + (i % 4)}T08:00:00.000Z`, regression: 'Found by new feature testing', status: DONE_6386.includes(n) ? 'Done' : 'Closed',
  resolution: DONE_6386.includes(n) ? 'Done' : 'Will Not Fix', resolutiondate: '2026-11-21T08:00:00.000Z',
}))
// BCIN-7001 (Done 2026-10-05): one child defect, Regression Yes, still open.
export const DEFECT_7001 = defectRow('BCIN-7001', 'BCIN-7101', { created: '2026-10-04T00:00:00.000Z', status: 'In Progress', regression: 'Yes', joinedBy: 'parent' })

export const ROWS = [
  ...DEFECTS_6386,
  DEFECT_7001,
  BCIN_6386,
  full('BCIN-7001', '2026-10-01T00:00:00.000Z', '2026-10-03T00:00:00.000Z', '2026-10-04T00:00:00.000Z', '2026-10-05T00:00:00.000Z', 'Done', { aiTested: true }),
  full('BCIN-7002', '2026-10-01T00:00:00.000Z', '2026-10-07T00:00:00.000Z', '2026-10-10T00:00:00.000Z', '2026-10-11T00:00:00.000Z', 'Validated'),
  // Straight from In Progress to Done: lead time yes, every stage left out.
  deliveryRow('BCIN-7003', { status: 'Done', transitions: [t('To Do', 'In Progress', '2026-10-01T00:00:00.000Z'), t('In Progress', 'Done', '2026-10-03T00:00:00.000Z')] }),
  // Waiting for QA, after one move back from Ready For Validation.
  deliveryRow('BCIN-7004', {
    status: 'Ready For Validation',
    transitions: [
      t('To Do', 'In Progress', '2026-10-01T00:00:00.000Z'), t('In Progress', 'Ready For Validation', '2026-10-03T00:00:00.000Z'),
      t('Ready For Validation', 'In Progress', '2026-10-04T00:00:00.000Z'), t('In Progress', 'Ready For Validation', '2026-10-05T00:00:00.000Z'),
    ],
  }),
  deliveryRow('BCIN-7005', { status: 'Done', transitions: [t('To Do', 'Done', '2026-10-02T00:00:00.000Z')] }),
  deliveryRow('BCIN-7006', { status: 'Rejected', transitions: [t('To Do', 'In Progress', '2026-10-01T00:00:00.000Z'), t('In Progress', 'Rejected', '2026-10-02T00:00:00.000Z')] }),
  deliveryRow('BCIN-7007', { status: 'Done', transitions: null, transitionsReason: 'CHANGELOG_UNREADABLE' }),
  deliveryRow('BCIN-7008', { status: 'To Do', transitions: [] }),
  deliveryRow('BCIN-7009', { release: '27.1', status: 'Done', transitions: [t('To Do', 'In Progress', '2026-12-01T00:00:00.000Z'), t('In Progress', 'Done', '2026-12-04T00:00:00.000Z')] }),
]

export const receipt = (release, status = 'ok') => ({
  sourceId: `delivery@${release}`, status, startedAt: '2026-11-24T08:00:00.000Z', finishedAt: '2026-11-24T08:01:00.000Z',
  itemsRead: 1, itemsExpected: null, quarantined: [], warnings: [], error: null,
})
export const RECEIPTS = [receipt('26.12'), receipt('27.1')]

// BCIN-6386's lead time in days, by hand: 11 days minus 04:24:17.665 = 934,542,335 ms.
export const LEAD_6386 = 934542335 / 86400000
