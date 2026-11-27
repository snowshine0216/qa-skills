import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { validateRow } from '../../../lib/ledger/schema.mjs'
import { normalizeHistories, summarizeHistory } from '../../../lib/readers/jira/changelog.mjs'
import { storedFields } from '../../../lib/readers/jira/facts.mjs'
import { buildOwnership, NO_OWNERSHIP } from '../../../lib/readers/jira/ownership.mjs'
import { issueRows } from '../../../lib/readers/jira/rows.mjs'
import { aiIssue, fixture, withFields } from './scenario.mjs'

const IDS = { qaOwner: 'customfield_10520', affectedCustomers: 'customfield_10355' }
const READ_AT = '2026-11-14T10:00:00.000Z'
const DONE = new Set(['Done'])
const OWNERSHIP = buildOwnership(fixture('search-owned-p0').issues)
const linked = (key) => fixture('search-linked-p0').issues.find((i) => i.key === key)
const stored = (issue) => storedFields(issue, IDS).stored
const history = (key) => summarizeHistory(normalizeHistories(fixture(`issue-${key}`).changelog), DONE)
const rowsOf = (issue, { ownership = OWNERSHIP, hist = null } = {}) => issueRows(stored(issue), { ownership, history: hist, readAt: READ_AT })
const lane = (rows, name) => rows.find((r) => r.lane === name)

describe('issueRows: defect row', () => {
  it('ids, date = created, project = key prefix, source = jira-search with a sha256 of the stored fields', () => {
    const defect = lane(rowsOf(aiIssue('BCIN-10445'), { hist: history('BCIN-10445') }), 'defect')
    expect(defect).toMatchObject({ id: 'defect:BCIN-10445', lane: 'defect', date: '2026-10-24', project: 'BCIN', view: null, job: null, model: null })
    const hash = `sha256:${createHash('sha256').update(JSON.stringify(stored(aiIssue('BCIN-10445')))).digest('hex')}`
    expect(defect.source).toEqual({ kind: 'jira-search', ref: 'jira:BCIN-10445', hash, readAt: READ_AT })
  })

  it('facts the metrics read: labels, resolution, archived false, mergedPrs 0, created, status', () => {
    const { facts } = lane(rowsOf(aiIssue('BCIN-10445'), { hist: history('BCIN-10445') }), 'defect')
    expect(facts).toMatchObject({
      labels: ['ai-discovered'], resolution: 'Will Not Fix', archived: false, mergedPrs: 0, status: 'Done',
      created: '2026-10-24T01:29:04.814-0400', reopenedAt: null, workflow: null, aiClaimed: true,
    })
  })

  it('links (sorted keys) and featureKeys (the owned features among them)', () => {
    expect(lane(rowsOf(aiIssue('BCIN-10445')), 'defect').facts).toMatchObject({
      links: ['BCIN-10468', 'BCIN-9416'], featureKeys: ['BCIN-9416'], onOwnedFeature: true,
    })
    expect(lane(rowsOf(linked('BCIN-10504')), 'defect').facts).toMatchObject({ links: ['BCIN-9416'], featureKeys: ['BCIN-9416'], aiClaimed: false })
    const unowned = withFields(aiIssue('BCIN-10445'), { parent: null })
    expect(lane(rowsOf(unowned), 'defect').facts).toMatchObject({ links: ['BCIN-10468'], featureKeys: [], onOwnedFeature: false })
  })

  it('a feature that links to the defect counts even when the defect side does not show the link', () => {
    const issue = withFields(aiIssue('BCFR-6617'), { issuelinks: [] })
    expect(lane(rowsOf(issue), 'defect').facts.featureKeys).toEqual(['BCIN-152'])
  })

  it('without ownership data: featureKeys [] and onOwnedFeature null', () => {
    expect(lane(rowsOf(aiIssue('BCIN-10445'), { ownership: NO_OWNERSHIP }), 'defect').facts).toMatchObject({ featureKeys: [], onOwnedFeature: null })
  })

  it('reopenedAt comes from the changelog', () => {
    const hist = { ...history('BCIN-10478'), reopenedAt: '2026-11-01T00:00:00.000-0400' }
    expect(lane(rowsOf(aiIssue('BCIN-10478'), { hist }), 'defect').facts.reopenedAt).toBe('2026-11-01T00:00:00.000-0400')
  })
})

describe('issueRows: verify row', () => {
  it('legacy ai-fix-confirmation = pass; label date from the changelog; eligible (Done + owned feature)', () => {
    const verify = lane(rowsOf(aiIssue('BCIN-10478'), { hist: history('BCIN-10478') }), 'verify')
    expect(verify).toMatchObject({ id: 'verify:BCIN-10478', date: '2026-10-27', source: { kind: 'jira-issue' } })
    expect(verify.facts).toMatchObject({ label: 'pass', labelAt: '2026-10-27T21:43:48.665-0400', labelDateBasis: 'changelog', reopened: false, eligible: true })
  })

  it('ai-verify-block = block', () => {
    const issue = withFields(aiIssue('BCIN-10478'), { labels: ['ai-verify-block'] })
    expect(lane(rowsOf(issue), 'verify').facts.label).toBe('block')
  })

  it('ai-verify-blocked = block and ai-verify-failed = fail, each named by its label', () => {
    const blocked = lane(rowsOf(withFields(aiIssue('BCIN-10478'), { labels: ['ai-discovered', 'ai-verify-blocked'] })), 'verify')
    const failed = lane(rowsOf(withFields(aiIssue('BCIN-10478'), { labels: ['ai-verify-failed'] })), 'verify')
    expect(blocked.facts).toMatchObject({ label: 'block', labelName: 'ai-verify-blocked' })
    expect(failed.facts).toMatchObject({ label: 'fail', labelName: 'ai-verify-failed' })
  })

  it('without a changelog the label date falls back to resolutiondate and reopened is null', () => {
    const verify = lane(rowsOf(aiIssue('BCIN-10478')), 'verify')
    expect(verify.facts).toMatchObject({ labelAt: '2026-10-27T21:43:43.471-0400', labelDateBasis: 'resolutiondate', reopened: null })
    expect(verify.source.kind).toBe('jira-search')
  })

  it('reopened within 30 days of the label vs after', () => {
    const base = history('BCIN-10478')
    const reopen = (at) => ({ ...base, events: [...base.events, { at, kind: 'reopened' }] })
    expect(lane(rowsOf(aiIssue('BCIN-10478'), { hist: reopen('2026-11-10T00:00:00.000-0400') }), 'verify').facts.reopened).toBe(true)
    expect(lane(rowsOf(aiIssue('BCIN-10478'), { hist: reopen('2026-12-10T00:00:00.000-0400') }), 'verify').facts.reopened).toBe(false)
  })

  it.each([
    ['QA Owner on the defect', withFields(linked('BCIN-10631'), { issuelinks: [] }), { ...OWNERSHIP, ownedKeys: new Set([...OWNERSHIP.ownedKeys, 'BCIN-10631']), featureLinks: new Map() }, true],
    ['owner of the linked feature', linked('BCIN-10631'), OWNERSHIP, true],
    ['neither', withFields(linked('BCIN-10631'), { issuelinks: [] }), { ...OWNERSHIP, featureLinks: new Map() }, false],
    ['not resolved Done', withFields(linked('BCIN-10631'), { resolution: { name: 'Will Not Fix' } }), OWNERSHIP, false],
  ])('eligible: %s', (_name, issue, ownership, eligible) => {
    const verify = lane(rowsOf(issue, { ownership }), 'verify')
    expect(verify?.facts.eligible ?? false).toBe(eligible)
  })

  it('an eligible defect without a verify label still gets a verify row (label null) for verify.coverage', () => {
    const verify = lane(rowsOf(linked('BCIN-10631')), 'verify')
    expect(verify.facts).toMatchObject({ label: null, eligible: true, reopened: null })
    expect(verify.date).toBe('2026-11-05') // resolution day: when verification became due
  })

  it('no verify label and not eligible → no verify row; ownership unknown → eligible null', () => {
    expect(lane(rowsOf(aiIssue('BCIN-10445')), 'verify')).toBe(undefined)
    expect(lane(rowsOf(aiIssue('BCIN-10478'), { ownership: NO_OWNERSHIP }), 'verify').facts.eligible).toBe(null)
  })
})

// SPEC defect-verify-auto-mode B2: each verify row keeps its QA owner for the per-owner coverage drilldown.
describe('issueRows: verify row QA owner', () => {
  const ada = { accountId: 'acc-1', displayName: 'Ada Lovelace', emailAddress: 'ada@example.com' }
  const bob = { accountId: 'acc-2', displayName: 'Bob' }
  const withOwners = (owners) => ({ ...OWNERSHIP, owners: new Map(owners) })

  it('the defect\'s own QA Owner wins over its owned feature\'s', () => {
    const issue = withFields(linked('BCIN-10631'), { customfield_10520: ada })
    const verify = lane(rowsOf(issue, { ownership: withOwners([['BCIN-152', bob]]) }), 'verify')
    expect(verify.facts.qaOwner).toEqual({ accountId: 'acc-1', displayName: 'Ada Lovelace' })
    expect(JSON.stringify(verify)).not.toContain('example.com')
  })

  it('with no QA Owner on the defect, the owned feature\'s owner', () => {
    const verify = lane(rowsOf(linked('BCIN-10631'), { ownership: withOwners([['BCIN-152', { accountId: 'acc-2', displayName: 'Bob' }]]) }), 'verify')
    expect(verify.facts.featureKeys).toContain('BCIN-152')
    expect(verify.facts.qaOwner).toEqual({ accountId: 'acc-2', displayName: 'Bob' })
  })

  it('no owner anywhere → null', () => {
    expect(lane(rowsOf(linked('BCIN-10631')), 'verify').facts.qaOwner).toBe(null)
  })
})

describe('issueRows: escape row', () => {
  it('ai-escaped label or Affected Customers set → escape true', () => {
    const byLabel = withFields(aiIssue('BCIN-10445'), { labels: ['ai-discovered', 'ai-escaped'] })
    const byField = withFields(aiIssue('BCIN-10445'), { customfield_10355: 'CUSTOMER-REDACTED' })
    expect(lane(rowsOf(byLabel), 'escape')).toMatchObject({ id: 'escape:BCIN-10445', date: '2026-10-24', facts: { escape: true, feature: 'BCIN-9416' } })
    expect(lane(rowsOf(byField), 'escape').facts.escape).toBe(true)
  })

  it('neither → escape false (the row is the population of escape.rate)', () => {
    expect(lane(rowsOf(aiIssue('BCIN-10445')), 'escape').facts.escape).toBe(false)
  })
})

describe('every row is a valid claim row', () => {
  it('passes validateRow for all recorded issues', () => {
    const issues = [...fixture('search-ai-p0').issues, ...fixture('search-linked-p0').issues]
    const rows = issues.flatMap((issue) => rowsOf(issue))
    expect(rows.length).toBeGreaterThan(issues.length)
    rows.forEach((row) => expect(validateRow(row), row.id).toEqual({ ok: true, errors: [] }))
  })
})
