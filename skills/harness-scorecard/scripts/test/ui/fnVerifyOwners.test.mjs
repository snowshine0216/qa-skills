// Defect verify → Verify section: the coverage tile's scope and its QA owner drilldown (SPEC defect-verify-auto-mode
// B2, B3). Pure HTML over a real /api/functions body.
import { describe, expect, it } from 'vitest'
import { apiResponse } from '../../lib/ui/api.mjs'
import { functionPanel } from '../../../ui/js/render/fnPanel.js'
import { verifyOwnersTable } from '../../../ui/js/render/fnVerifyOwners.js'

const source = { kind: 't', ref: 't', hash: null, readAt: '2026-11-16T00:00:00Z' }
const verify = (key, facts) => ({ id: `verify:${key}`, lane: 'verify', date: '2026-11-13', project: 'BCIN', view: null, job: null, model: null, source, facts: { label: null, eligible: true, featureKeys: [], ...facts }, corrections: [], verdictOverride: null })
const ada = { accountId: 'acc-1', displayName: 'Ada <b>Lovelace</b>' }
const rows = [
  verify('BCIN-1', { label: 'pass', qaOwner: ada }),
  verify('BCIN-2', { qaOwner: ada }),
  verify('BCIN-3', {}),
]
const jira = (ownerScope) => ({ sourceId: 'jira', status: 'ok', startedAt: 'a', finishedAt: 'b', itemsRead: 1, itemsExpected: null, quarantined: [], warnings: [], error: null, ownerScope })
const dvFn = (receipts) => apiResponse('/api/functions', new URLSearchParams(), { rows, receipts }, '2026-11-30').body.functions.find((f) => f.id === 'defect-verify')

describe('coverage tile scope (B2)', () => {
  it('names the QA consumption team when the eligible population was read for the roster', () => {
    const html = functionPanel(dvFn([jira({ kind: 'team', name: 'QA consumption team', owners: 13 })]))
    expect(html).toContain('Scope: QA consumption team (13 owners)')
  })

  it('the team scope expands into its QA owners, each with eligible / verified counts', () => {
    const html = functionPanel(dvFn([jira({ kind: 'team', name: 'QA consumption team', owners: 2, accounts: ['acc-1', 'acc-2'] })]))
    const scope = html.slice(html.indexOf('<details class="verify-scope"'), html.indexOf('</details>', html.indexOf('<details class="verify-scope"')))
    expect(scope).toContain('<summary>Scope: QA consumption team (2 owners)</summary>')
    expect(scope).toContain('Ada &lt;b&gt;Lovelace&lt;/b&gt;')
    expect(scope).toMatch(/acc-2[\s\S]*0 eligible/)
  })

  it('says "you only" otherwise', () => {
    expect(functionPanel(dvFn([jira(undefined)]))).toContain('Scope: you only')
  })
})

describe('coverage by QA owner (B3)', () => {
  const fn = dvFn([jira({ kind: 'team', name: 'QA consumption team', owners: 13 })])

  it('one row per owner (escaped), coverage and Jira-linked keys; "no QA owner recorded" last', () => {
    const html = verifyOwnersTable(fn, {})
    expect(html).toContain('Ada &lt;b&gt;Lovelace&lt;/b&gt;')
    expect(html).not.toContain('<b>Lovelace</b>')
    const body = html.slice(html.indexOf('<tbody>'))
    expect(body.indexOf('Ada')).toBeLessThan(body.indexOf('no QA owner recorded'))
    expect(html).toContain('50%')
    expect(html).toContain('href="https://strategyagile.atlassian.net/browse/BCIN-2"')
    expect(html).toMatch(/<details class="verify-owners"[^>]*><summary>Coverage by QA owner \(2\)<\/summary>/)
  })

  it('sorts and filters like the other tables', () => {
    const html = verifyOwnersTable(fn, {})
    expect(html).toContain('data-sort-table="verify-owners" data-sort-column="coverage"')
    expect(html).toContain('<select data-table="verify-owners" data-column="owner">')
    const sorted = verifyOwnersTable(fn, { sorts: { 'verify-owners': { column: 'eligible', dir: 'asc' } } })
    const body = sorted.slice(sorted.indexOf('<tbody>'))
    expect(body.indexOf('no QA owner recorded')).toBeLessThan(body.indexOf('Ada'))
  })

  it('renders under the Verify section of the tab, before the cost block', () => {
    const html = functionPanel(fn)
    expect(html.indexOf('Coverage by QA owner')).toBeGreaterThan(html.indexOf('h-defect-verify-0'))
    expect(html.indexOf('Coverage by QA owner')).toBeLessThan(html.indexOf('Cost · time · model'))
  })

  it('no eligible defect → a note, no table', () => {
    expect(verifyOwnersTable({ verifyCoverage: { scope: null, owners: [] } }, {})).toContain('No eligible defect in this span.')
    expect(verifyOwnersTable({}, {})).toBe('')
  })
})
