import { describe, expect, it } from 'vitest'
import { storedFields } from '../../../lib/readers/jira/facts.mjs'
import { aiIssue, fixture, withFields } from './scenario.mjs'

const IDS = { qaOwner: 'customfield_10520', affectedCustomers: 'customfield_10355' }

describe('storedFields (the only Jira fields the ledger keeps)', () => {
  it('keeps the minimal fields of a recorded issue', () => {
    expect(storedFields(aiIssue('BCIN-10445'), IDS)).toEqual({
      ok: true,
      stored: {
        key: 'BCIN-10445', project: 'BCIN', issuetype: 'Defect', status: 'Done', statusCategory: 'done',
        resolution: 'Will Not Fix', resolutiondate: '2026-10-24T01:47:07.207-0400', created: '2026-10-24T01:29:04.814-0400',
        labels: ['ai-discovered'], fixVersions: ['Never'], parent: 'BCIN-9416',
        links: ['BCIN-10468', 'BCIN-9416'], qaOwnerSet: false, affectedCustomersSet: false,
      },
    })
  })

  it('links = sorted, unique issue keys of inward and outward links plus the parent; keys only', () => {
    const issue = withFields(aiIssue('BCFR-6617'), {
      issuelinks: [
        { type: { name: 'Relates' }, outwardIssue: { key: 'BCIN-9', fields: { summary: 'secret', issuetype: { name: 'Story' } } } },
        ...aiIssue('BCFR-6617').fields.issuelinks,
        { type: { name: 'Blocks' }, inwardIssue: { key: 'BCIN-152' } },
      ],
    })
    const { stored } = storedFields(issue, IDS)
    expect(stored.links).toEqual(['BCIN-152', 'BCIN-9'])
    expect(JSON.stringify(stored)).not.toContain('secret')
  })

  it('an issue with no links has links []', () => {
    expect(storedFields(fixture('search-linked-p0').issues.find((i) => i.key === 'BCIN-10478'), IDS).stored.links).toEqual(['BCIN-152'])
    expect(storedFields(withFields(aiIssue('BCIN-10776'), { parent: null }), IDS).stored.links).toEqual([])
  })

  it('stores only whether QA Owner / Affected Customers are set, never their values', () => {
    const issue = withFields(aiIssue('BCIN-10478'), { customfield_10520: { accountId: 'redacted' }, customfield_10355: 'CUSTOMER-REDACTED' })
    const { stored } = storedFields(issue, IDS)
    expect(stored).toMatchObject({ qaOwnerSet: true, affectedCustomersSet: true })
    expect(JSON.stringify(stored)).not.toMatch(/redacted|CUSTOMER-/)
  })

  it('a field that was not discovered gives a null fact', () => {
    expect(storedFields(aiIssue('BCIN-10478'), { qaOwner: null, affectedCustomers: null }).stored)
      .toMatchObject({ qaOwnerSet: null, affectedCustomersSet: null })
  })

  it.each([
    [{ key: 'BCIN-1' }, 'MISSING_FIELDS'],
    [{ fields: {} }, 'BAD_KEY'],
    [{ key: 'not a key', fields: {} }, 'BAD_KEY'],
    [withFields(aiIssue('BCIN-10478'), { created: 'yesterday' }), 'BAD_CREATED'],
    [withFields(aiIssue('BCIN-10478'), { labels: 'ai-filed' }), 'BAD_LABELS'],
  ])('malformed issue %# → %s', (issue, reason) => {
    expect(storedFields(issue, IDS)).toMatchObject({ ok: false, reason })
  })
})
