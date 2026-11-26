// Rows for the attribution tests (SPEC-feature-delivery §5.3, T6), shaped like the readers' rows
// (readers/delivery/customers.mjs, causation.mjs). Hand-computed expectations live in the tests.
//   BCIN-6000: delivered (Validated 2026-10-20), family BCIN-6000, BCIN-6100, BCIN-6101.
//   BCIN-6001: not delivered, family BCIN-6001.  BCIN-7002: delivered 2026-10-11, family BCIN-7002.
//   Defects:
//   - BCIN-6160 family (parent) of 6000, Regression Yes, created 2026-10-25, a customer defect, also found
//     by the customer search → jira, R2 hit, one customer unit;
//   - BCIN-6150 family of 6000, Regression Yes, created 2026-10-05 (before delivery) → not R2;
//   - BCIN-9001 customer, parent BI-961 (a release bucket outside the population) → not mapped;
//   - BCIN-9003 customer, no link, Regression Yes, created 2026-11-04; causation PR carries BCIN-6100 → causation 6000, R2;
//   - BCIN-9005 customer linked to BCIN-6001; causation PR carries BCIN-6101 → causation beats jira: 6000;
//   - BCIN-9004 customer linked to BCIN-6001 (not delivered), Regression Yes → customer jira 6001; R2 pending;
//   - BCVE-10283 causation only (not read by any search), PR carries BCIN-6100 → customer unit, causation 6000;
//   - BCVE-11111 causation only, PR carries BCIN-1 (no family) → never a unit.
import { defectRow, deliveryRow } from './deliveryFixtures.mjs'

const t = (from, to, at) => ({ from, to, at })
const READ_AT = '2026-11-24T08:00:00.000Z'

const feature = (key, familyKeys, done) => {
  const row = deliveryRow(key, {
    status: done ? 'Validated' : 'In Progress',
    transitions: [t('To Do', 'In Progress', '2026-10-01T00:00:00.000Z'), ...(done ? [t('In Progress', 'Validated', done)] : [])],
  })
  return { ...row, facts: { ...row.facts, familyKeys } }
}

export const customerRow = (key, { release = '26.12', created, regression = null, parent = null, linkKeys = [], labels = [], affectedCustomers = true }) => ({
  id: `delivery-customer:${release}:${key}`, lane: 'delivery-customer', date: created.slice(0, 10), project: key.split('-')[0],
  view: null, job: null, model: null, corrections: [], verdictOverride: null,
  facts: { key, release, created, resolutiondate: null, resolution: null, status: 'Open', regression, labels, affectedCustomers, summary: `Customer ${key}`, assignee: null, parent, linkKeys },
  source: { kind: `delivery-jira@${release}`, ref: `jira:${key}`, hash: null, readAt: READ_AT },
})

export const causationRow = (defectKey, keys, number = 12147) => ({
  id: `delivery-causation:${defectKey}`, lane: 'delivery-causation', date: '2026-05-19', project: defectKey.split('-')[0],
  view: null, job: null, model: null, corrections: [], verdictOverride: null,
  facts: {
    defectKey, changeStatus: 'proven-regression', causalStatus: 'established', schemaVersion: 2,
    introducingPr: { repo: 'mstr-kiai/server', number, url: `https://github.com/mstr-kiai/server/pull/${number}`, title: `${keys.join(' ')} change`, keys },
  },
  source: { kind: 'delivery-causation', ref: `customer-defect-analysis:${defectKey}`, hash: null, readAt: READ_AT },
})

const withFacts = (row, extra) => ({ ...row, facts: { ...row.facts, ...extra } })

export const F6000 = feature('BCIN-6000', ['BCIN-6000', 'BCIN-6100', 'BCIN-6101'], '2026-10-20T00:00:00.000Z')
export const F6001 = feature('BCIN-6001', ['BCIN-6001'], null)
export const F7002 = feature('BCIN-7002', ['BCIN-7002'], '2026-10-11T00:00:00.000Z')

export const D6160 = withFacts(defectRow('BCIN-6000', 'BCIN-6160', { created: '2026-10-25T07:00:00.000Z', regression: 'Yes', joinedBy: 'parent', status: 'In Progress' }), { labels: ['ai-escaped'], affectedCustomers: true })
export const D6150 = defectRow('BCIN-6000', 'BCIN-6150', { created: '2026-10-05T07:00:00.000Z', regression: 'Yes', joinedBy: 'parent', resolution: 'Done', resolutiondate: '2026-10-08T00:00:00.000Z' })
export const C6160 = customerRow('BCIN-6160', { created: '2026-10-25T07:00:00.000Z', regression: 'Yes', parent: 'BCIN-6000', labels: ['ai-escaped'] })
export const C9001 = customerRow('BCIN-9001', { created: '2026-11-02T08:00:00.000Z', regression: 'Yes', parent: 'BI-961' })
export const C9003 = customerRow('BCIN-9003', { created: '2026-11-04T08:00:00.000Z', regression: 'Yes' })
export const C9005 = customerRow('BCIN-9005', { created: '2026-11-06T08:00:00.000Z', regression: 'No', linkKeys: ['BCIN-6001'] })
export const C9004 = customerRow('BCIN-9004', { created: '2026-11-05T08:00:00.000Z', regression: 'Yes', linkKeys: ['BCIN-6001'] })

export const CAUSATIONS = [
  causationRow('BCIN-9003', ['BCIN-6100']), causationRow('BCIN-9005', ['BCIN-6101'], 12200),
  causationRow('BCVE-10283', ['BCIN-6100'], 12300), causationRow('BCVE-11111', ['BCIN-1'], 12400),
]

// T8 blame (method 3). Customer defects resolved Done with a delivery-blame row each:
//   BCIN-9006 created 2026-11-07, Regression Yes: fix server#14314 changed 3 lines; 2 last touched by server#12001
//     (BCIN-6101, in BCIN-6000's family), 1 by server#12002 (BCIN-6150, a defect of BCIN-6000) → blame 6000, R2;
//   BCIN-9007 created 2026-11-08: the only blamed change (BCIN-7002) was committed 2026-12-01, after → not mapped;
//   BCIN-9008: no merged fix PR → not mapped.
const done = (row) => withFacts(row, { resolution: 'Done', resolutiondate: '2026-11-20T00:00:00.000Z', status: 'Done' })
export const C9006 = done(customerRow('BCIN-9006', { created: '2026-11-07T08:00:00.000Z', regression: 'Yes' }))
export const C9007 = done(customerRow('BCIN-9007', { created: '2026-11-08T08:00:00.000Z', regression: 'No' }))
export const C9008 = done(customerRow('BCIN-9008', { created: '2026-11-09T08:00:00.000Z', regression: 'No' }))

const change = (number, title, lines, committedAt) => ({ repo: 'mstr-kiai/server', number, commit: String(number).padStart(40, '0'), committedAt, title, keys: title.match(/[A-Z]+-\d+/g) ?? [], lines })
const fix = (lines, skipped = {}) => ({ repo: 'mstr-kiai/server', number: 14314, url: 'https://github.com/mstr-kiai/server/pull/14314', mergedAt: '2026-11-19T00:00:00Z', base: 'a'.repeat(40), files: lines ? 1 : 0, lines, skipped })
export const blameRowOf = (defectKey, { status = 'blamed', fixPrs = [], blamed = [], release = '26.12' }) => ({
  id: `delivery-blame:${release}:${defectKey}`, lane: 'delivery-blame', date: '2026-11-07', project: defectKey.split('-')[0],
  view: null, job: null, model: null, corrections: [], verdictOverride: null,
  facts: { defectKey, release, status, fixPrs, blamed, blamedMore: 0 },
  source: { kind: `delivery-github@${release}`, ref: `github-blame:${defectKey}`, hash: null, readAt: READ_AT },
})
export const BLAME_ROWS = [
  blameRowOf('BCIN-9006', { fixPrs: [fix(3)], blamed: [change(12001, 'BCIN-6101; feature work', 2, '2026-09-01T00:00:00Z'), change(12002, 'BCIN-6150; fix', 1, '2026-10-06T00:00:00Z')] }),
  blameRowOf('BCIN-9007', { fixPrs: [fix(1)], blamed: [change(12500, 'BCIN-7002; later work', 1, '2026-12-01T00:00:00Z')] }),
  blameRowOf('BCIN-9008', { status: 'no-fix-pr' }),
]
export const BLAME_CUSTOMERS = [C9006, C9007, C9008]

export const ATTRIBUTION_ROWS = [F6000, F6001, F7002, D6160, D6150, C6160, C9001, C9003, C9005, C9004, ...CAUSATIONS]
