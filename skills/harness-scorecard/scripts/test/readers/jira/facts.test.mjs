import { describe, expect, it } from 'vitest'
import { storedFields } from '../../../lib/readers/jira/facts.mjs'
import { aiIssue, fixture, withFields } from './scenario.mjs'

const IDS = { qaOwner: 'customfield_10520', affectedCustomers: 'customfield_10355', regression: 'customfield_10040' }

describe('storedFields (the only Jira fields the ledger keeps)', () => {
  it('keeps the minimal fields of a recorded issue', () => {
    expect(storedFields(aiIssue('BCIN-10445'), IDS)).toEqual({
      ok: true,
      stored: {
        key: 'BCIN-10445', project: 'BCIN', issuetype: 'Defect', status: 'Done', statusCategory: 'done',
        resolution: 'Will Not Fix', resolutiondate: '2026-10-24T01:47:07.207-0400', created: '2026-10-24T01:29:04.814-0400',
        labels: ['ai-discovered'], fixVersions: ['Never'], parent: 'BCIN-9416',
        links: ['BCIN-10468', 'BCIN-9416'], qaOwnerSet: false, qaOwner: null, affectedCustomersSet: false, regression: null,
        summary: null, assignee: null, updated: null,
      },
    })
  })

  // SPEC-data-accuracy §4.6: Jira last updated orders the defect tables; it is optional.
  it('keeps updated as Jira sent it when it is an instant', () => {
    const issue = withFields(aiIssue('BCIN-10445'), { updated: '2026-11-02T09:00:00.000-0400' })
    expect(storedFields(issue, IDS).stored.updated).toBe('2026-11-02T09:00:00.000-0400')
  })
  it('a missing or bad updated is null and never quarantines the row', () => {
    expect(storedFields(withFields(aiIssue('BCIN-10445'), { updated: 'yesterday' }), IDS)).toMatchObject({ ok: true, stored: { updated: null } })
    expect(storedFields(withFields(aiIssue('BCIN-10445'), { updated: 42 }), IDS)).toMatchObject({ ok: true, stored: { updated: null } })
    expect(storedFields(withFields(aiIssue('BCIN-10445'), { updated: null }), IDS)).toMatchObject({ ok: true, stored: { updated: null } })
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

  it('stores only whether Affected Customers is set, never its value', () => {
    const issue = withFields(aiIssue('BCIN-10478'), { customfield_10520: { accountId: 'acc-1' }, customfield_10355: 'CUSTOMER-REDACTED' })
    const { stored } = storedFields(issue, IDS)
    expect(stored).toMatchObject({ qaOwnerSet: true, affectedCustomersSet: true })
    expect(JSON.stringify(stored)).not.toMatch(/CUSTOMER-/)
  })

  // SPEC defect-verify-auto-mode B2: the defect's QA owner, account id and display name only.
  it('stores the QA Owner as { accountId, displayName } and nothing else of the user', () => {
    const user = { accountId: 'acc-1', displayName: 'Ada Lovelace', emailAddress: 'ada@example.com', avatarUrls: { x: 'https://a' } }
    const { stored } = storedFields(withFields(aiIssue('BCIN-10478'), { customfield_10520: user }), IDS)
    expect(stored.qaOwner).toEqual({ accountId: 'acc-1', displayName: 'Ada Lovelace' })
    expect(JSON.stringify(stored)).not.toMatch(/example\.com|avatar/)
    expect(storedFields(aiIssue('BCIN-10478'), IDS).stored.qaOwner).toBe(null)
    expect(storedFields(aiIssue('BCIN-10478'), { qaOwner: null }).stored.qaOwner).toBe(null)
  })

  it('keeps the summary (trimmed) but never the description (spec §4.8)', () => {
    const issue = withFields(aiIssue('BCIN-10445'), { summary: '  Grid breaks on resize \n', description: 'Secret repro steps' })
    const { stored } = storedFields(issue, IDS)
    expect(stored.summary).toBe('Grid breaks on resize')
    expect(JSON.stringify(stored)).not.toContain('Secret')
  })

  it('caps the summary at 200 characters; a blank or non-string summary is null', () => {
    const long = 'x'.repeat(250)
    expect(storedFields(withFields(aiIssue('BCIN-10445'), { summary: long }), IDS).stored.summary).toBe('x'.repeat(200))
    expect(storedFields(withFields(aiIssue('BCIN-10445'), { summary: '   ' }), IDS).stored.summary).toBe(null)
    expect(storedFields(withFields(aiIssue('BCIN-10445'), { summary: { text: 'rich' } }), IDS).stored.summary).toBe(null)
  })

  it('keeps the assignee display name only: no account id, no email', () => {
    const assignee = { accountId: 'acc-redacted', emailAddress: 'someone@example.invalid', displayName: 'Ada Lovelace', avatarUrls: {} }
    const { stored } = storedFields(withFields(aiIssue('BCIN-10445'), { assignee }), IDS)
    expect(stored.assignee).toBe('Ada Lovelace')
    expect(JSON.stringify(stored)).not.toMatch(/acc-redacted|example\.invalid/)
    expect(storedFields(withFields(aiIssue('BCIN-10445'), { assignee: null }), IDS).stored.assignee).toBe(null)
    expect(storedFields(withFields(aiIssue('BCIN-10445'), { assignee: { displayName: '' } }), IDS).stored.assignee).toBe(null)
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

  it('stores the Regression option as a small fixed value (owner 2026-11-17), never free text', () => {
    const read = (value) => storedFields(withFields(aiIssue('BCIN-10445'), { customfield_10040: value }), IDS).stored.regression
    expect(read({ id: '10020', value: 'Yes' })).toBe('yes')
    expect(read({ id: '10384', value: 'Found by new feature testing' })).toBe('new-feature')
    expect(read({ id: '10021', value: 'No' })).toBe('no')
    expect(read({ id: '99999', value: 'Something new' })).toBe('other')
    expect(read(null)).toBe(null)
    expect(read([{ id: '10020', value: 'Yes' }])).toBe('yes')
  })

  it('an unknown Regression field id stores null, never a guess', () => {
    const issue = withFields(aiIssue('BCIN-10445'), { customfield_10040: { id: '10020', value: 'Yes' } })
    expect(storedFields(issue, { ...IDS, regression: null }).stored.regression).toBe(null)
  })
})
