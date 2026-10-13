import { digestBytes } from '../../../evidence/codec.mjs'

export const q3Cutoff = '2026-10-31T00:00:00+08:00'
export const q4Cutoff = '2027-01-31T00:00:00+08:00'
export const initialFields = () => ({ issueType: 'Defect', affectedCustomers: ['synthetic-customer'],
  assignee: 'xuyin_mstr', product: 'Library', severity: 'P2', scheduled: false,
  escalated: false, regression: false, statusId: 'open', resolution: null })
export const event = (id, at, changes) => ({ id, at, changes })

export function issue(overrides = {}) {
  const events = [event('done-1', '2026-08-01T00:00:00+08:00', { statusId: 'done', resolution: 'Fixed' }),
    event('reopen-1', '2026-08-10T00:00:00+08:00', { statusId: 'open', resolution: null }),
    event('done-2', '2026-09-01T00:00:00+08:00', { statusId: 'done', resolution: 'Fixed' })]
  return { key: 'BCIN-1', project: 'BCIN', created: '2026-07-01T00:00:00+08:00',
    creationSource: { sourceId: 'jira-frozen', authoritative: true },
    history: { sourceId: 'jira-frozen', authoritative: true, status: 'complete',
      observedThrough: q4Cutoff, initial: { at: '2026-07-01T00:00:00+08:00', fields: initialFields() },
      total: events.length, pages: [{ startAt: 0, total: events.length, events }] },
    works: [], ...overrides }
}

export function snapshot(issues = [issue()]) {
  const content = 'Synthetic authoritative-shape Jira histories and frozen mapping; no live access'
  return { contract: 'customer-cohorts/v1', sourceRules: { id: 'personal-consumption', version: '1' },
    mapping: { id: 'frozen-product-status', version: '1', authoritative: true, frozen: true,
      sourceId: 'jira-frozen', products: { Library: { consumption: true }, Authoring: { consumption: false } },
      statuses: { open: 'indeterminate', done: 'done', closed: 'done' } },
    inventory: { sourceId: 'jira-frozen', authoritative: true, status: 'complete',
      keys: [...new Set(issues.map(item => item.key))], total: new Set(issues.map(item => item.key)).size },
    sources: [{ sourceId: 'jira-frozen', kind: 'jira-history', authoritative: true, status: 'complete',
      coverage: 'All synthetic keys, initial fields and paginated changes through January cutoff',
      evidence: [{ content, sha256: digestBytes(content), sanitized: true }] }], issues }
}
