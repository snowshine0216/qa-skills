import { describe, expect, it } from 'vitest'
import { normalizeSourceRecord, normalizeSourceRecordV2 } from '../lib/source-record.mjs'

const doc = (text) => ({
  type: 'doc',
  version: 1,
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
})

const SOURCE = {
  fieldIds: {
    affectedCustomers: 'customfield_1',
    latestStatus: 'customfield_2',
    release: 'customfield_3',
  },
  issue: {
    key: 'BCDA-10880',
    self: 'https://jira.test/rest/api/3/issue/1',
    fields: {
      summary: 'Customer-visible problem',
      description: doc('Reproduction description'),
      environment: doc('Customer environment'),
      created: '2026-08-02T01:00:00.000Z',
      updated: '2026-08-03T05:00:00.000Z',
      resolutiondate: null,
      assignee: { accountId: 'acct-1', displayName: 'Mengyuan Guan', emailAddress: 'hidden' },
      reporter: { accountId: 'acct-2', displayName: 'Support Engineer' },
      status: {
        id: '3', name: 'In Progress',
        statusCategory: { id: 4, key: 'indeterminate', name: 'In Progress' },
      },
      resolution: null,
      priority: { id: '2', name: 'High' },
      project: { id: '10', key: 'BCDA', name: 'BI-Dashboards CTC' },
      issuetype: { id: '20', name: 'Defect' },
      customfield_1: doc('Acme - CS100'),
      customfield_2: doc('Waiting for logs'),
      customfield_3: { id: '30', name: 'Unscheduled' },
    },
  },
  comments: [{
    id: 'comment-1',
    author: { accountId: 'acct-3', displayName: 'Human Support' },
    created: '2026-08-03T03:00:00.000Z',
    updated: '2026-08-03T03:01:00.000Z',
    body: doc('Human evidence'),
  }],
  changelog: [{
    id: 'history-1',
    author: { accountId: 'acct-4', displayName: 'Jira User' },
    created: '2026-08-03T04:00:00.000Z',
    items: [{
      field: 'assignee', fieldId: 'assignee',
      from: 'old-acct', fromString: 'Old Owner', to: 'acct-1', toString: 'Mengyuan Guan',
    }],
  }],
}

const V2_POLICY = {
  sourcePolicyVersion: 'customer-defect-source-v2',
  redactionProfileVersion: 'customer-defect-redaction-v2',
}

const V2_CATALOG = {
  affectedCustomers: { fieldId: 'customfield_1', catalogName: 'Affected Customers' },
  latestStatus: { fieldId: 'customfield_2', catalogName: 'Latest Status' },
  release: { fieldId: 'customfield_3', catalogName: 'Release' },
  executiveEscalation: { fieldId: 'customfield_5', catalogName: 'Executive Escalation' },
  caseStatusCandidate: { fieldId: 'customfield_4', catalogName: 'Case Status' },
}

describe('normalizeSourceRecord', () => {
  it('preserves identity, lifecycle, comments, and changelog provenance', () => {
    const record = normalizeSourceRecord(SOURCE)

    expect(record.schemaVersion).toBe(1)
    expect(record.issueKey).toBe('BCDA-10880')
    expect(record.sourceRevision).toBe('2026-08-03T05:00:00.000Z')
    expect(record.fields.assignee).toEqual({ accountId: 'acct-1', displayName: 'Mengyuan Guan' })
    expect(record.fields.status.categoryKey).toBe('indeterminate')
    expect(record.fields.descriptionText).toBe('Reproduction description')
    expect(record.fields.affectedCustomersText).toBe('Acme - CS100')
    expect(record.fields.release).toEqual({ id: '30', name: 'Unscheduled' })
    expect(record.comments[0]).toEqual({
      id: 'comment-1',
      author: { accountId: 'acct-3', displayName: 'Human Support' },
      created: '2026-08-03T03:00:00.000Z',
      updated: '2026-08-03T03:01:00.000Z',
      bodyText: 'Human evidence',
    })
    expect(record.changelog[0].items[0]).toEqual({
      field: 'assignee', fieldId: 'assignee',
      from: 'old-acct', fromString: 'Old Owner', to: 'acct-1', toString: 'Mengyuan Guan',
    })
    expect(JSON.stringify(record)).not.toContain('emailAddress')
  })

  it('does not mutate the Jira source bundle', () => {
    const before = structuredClone(SOURCE)
    normalizeSourceRecord(SOURCE)
    expect(SOURCE).toEqual(before)
  })
})

describe('normalizeSourceRecordV2', () => {
  it('preserves bounded provenance without persisting raw Jira or customer text', () => {
    const issue = structuredClone(SOURCE.issue)
    issue.fields.customfield_4 = { id: 'case-1', value: 'Investigating' }
    issue.fields.customfield_5 = { value: 'No' }
    issue.fields.project.projectTypeKey = 'software'
    issue.fields.customfield_3 = { id: '30', name: 'Unscheduled', released: false, archived: false }
    issue.fields.assignee.accountType = 'atlassian'
    const comments = [{ ...SOURCE.comments[0], author: { ...SOURCE.comments[0].author, accountType: 'atlassian' } }]

    const record = normalizeSourceRecordV2({
      issue, comments, changelog: SOURCE.changelog, catalog: V2_CATALOG, policy: V2_POLICY,
    })

    expect(record).toMatchObject({
      schemaVersion: 'customer-defect-triage/source-record/v2',
      issueKey: 'BCDA-10880',
      sourceRevision: '2026-08-03T05:00:00.000Z',
      sourcePolicyVersion: 'customer-defect-source-v2',
      redactionProfileVersion: 'customer-defect-redaction-v2',
      fields: {
        affectedCustomersPresent: true,
        caseStatusCandidate: { id: 'case-1', value: 'Investigating' },
        project: { id: '10', key: 'BCDA', name: 'BI-Dashboards CTC', projectTypeKey: 'software' },
        release: { id: '30', name: 'Unscheduled', released: false, archived: false },
      },
    })
    expect(record.comments[0].author).toEqual({ accountId: 'acct-3', accountType: 'atlassian' })
    expect(record.comments[0]).not.toHaveProperty('bodyText')
    expect(JSON.stringify(record)).not.toContain('Customer-visible problem')
    expect(JSON.stringify(record)).not.toContain('Reproduction description')
    expect(JSON.stringify(record)).not.toContain('Acme - CS100')
    expect(record.fields).not.toHaveProperty('serviceNowStatus')
    expect(record.checksum).toMatch(/^[a-f0-9]{64}$/)
  })

  it('is deterministic and does not mutate v2 input', () => {
    const issue = structuredClone(SOURCE.issue)
    issue.fields.customfield_4 = null
    issue.fields.customfield_5 = { value: 'No' }
    const input = { issue, comments: SOURCE.comments, changelog: SOURCE.changelog,
      catalog: V2_CATALOG, policy: V2_POLICY }
    const before = structuredClone(input)
    expect(normalizeSourceRecordV2(input)).toEqual(normalizeSourceRecordV2(input))
    expect(input).toEqual(before)
  })

  it.each([
    ['missing catalog field ID', { catalog: { ...V2_CATALOG, release: {} } }],
    ['missing status category shape', { issue: { ...SOURCE.issue, fields: { ...SOURCE.issue.fields, status: { id: '3', name: 'Open' } } } }],
  ])('fails closed for a %s', (_label, overrides) => {
    expect(() => normalizeSourceRecordV2({
      issue: { ...SOURCE.issue, fields: { ...SOURCE.issue.fields, customfield_4: null, customfield_5: { value: 'No' } } }, comments: SOURCE.comments, changelog: SOURCE.changelog,
      catalog: V2_CATALOG, policy: V2_POLICY, ...overrides,
    })).toThrow('v2 source record requires')
  })
})
