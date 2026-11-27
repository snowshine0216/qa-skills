// readJira end to end over the fake jira-read.sh (recorded, sanitized fixtures; no network).
import { afterEach, describe, expect, it } from 'vitest'
import { BASH_TIMEOUT_MS } from '../../../../../../test-support/childTimeouts.mjs'
import { validateRow } from '../../../lib/ledger/schema.mjs'
import { readJira } from '../../../lib/readers/jira/index.mjs'
import { CONSUMPTION_QA_OWNERS } from '../../../../../../lib/qa-owners/consumption.mjs'
import { aiIssue, fixture, makeScenario, page, withFields } from './scenario.mjs'

const READ_AT = '2026-11-14T10:00:00.000Z'
const BUDGET = 3 * BASH_TIMEOUT_MS
const AI_KEYS = ['BCFR-6617', 'BCIN-10445', 'BCIN-10478', 'BCIN-10776']
let scenario
afterEach(() => scenario?.cleanup())

const read = async (overrides = {}, options = {}) => {
  scenario = makeScenario(overrides)
  return readJira({ readAt: READ_AT, scriptPath: scenario.scriptPath, timeoutMs: BASH_TIMEOUT_MS, ...options })
}
const ids = (out, lane) => out.rows.filter((r) => r.lane === lane).map((r) => r.id.split(':')[1]).sort()
const row = (out, id) => out.rows.find((r) => r.id === id)

describe('readJira: TC ids from the ticket text (owner 2026-11-16)', () => {
  const claimPage = (key, fields) => page([{ key, fields }])

  it('only the claim-label text search asks for the description; only the ids are kept', async () => {
    const out = await read({ 'search-claim-p0.json': claimPage('BCIN-10445', { summary: 'Private title naming BCIN-9416_12', description: 'Private steps; TC85100_3' }) })
    const searches = scenario.calls().filter((c) => c.startsWith('search'))
    const text = searches.filter((c) => c.includes('labels in (ai-discovered, ai-filed)'))
    expect(text).toHaveLength(1)
    expect(text[0]).toContain(' summary,description 25')
    expect(searches.filter((c) => !text.includes(c)).some((c) => c.includes('description'))).toBe(false)
    expect(row(out, 'defect:BCIN-10445').facts.tcIds).toEqual(['BCIN-9416_12', 'TC85100_3'])
    expect(row(out, 'defect:BCIN-10478').facts.tcIds).toEqual([])
    expect(JSON.stringify(out)).not.toContain('Private')
  }, BUDGET)

  it('a failed text search only warns: the Jira source still reads, with no TC ids', async () => {
    const out = await read({ 'search-claim-p0.exit': '5' })
    expect(out.receipts[0].error).toBe(null)
    expect(out.receipts[0].warnings).toContainEqual(expect.objectContaining({ code: 'TC_TEXT_SEARCH_INCOMPLETE', status: 'error' }))
    expect(row(out, 'defect:BCIN-10445').facts.tcIds).toEqual([])
  }, BUDGET)
})

describe('readJira: feature rows (spec §4.8)', () => {
  const feature = (key) => ({ key, fields: { summary: `Feature ${key}`, assignee: { displayName: 'Ada Lovelace', accountId: 'acc-redacted' }, status: { name: 'Done' }, labels: ['web'], fixVersions: [{ name: '26.12' }], created: '2026-10-02T03:04:05.000-0400' } })

  it('defect rows carry summary and assignee from the same searches (no extra call)', async () => {
    const issues = fixture('search-ai-p0').issues.map((i) => (i.key === 'BCIN-10445' ? withFields(i, { summary: ' Grid breaks ', assignee: { displayName: 'Ada Lovelace', accountId: 'acc-redacted' } }) : i))
    const out = await read({ 'search-ai-p0.json': page(issues) })
    expect(row(out, 'defect:BCIN-10445').facts).toMatchObject({ summary: 'Grid breaks', assignee: 'Ada Lovelace' })
    expect(row(out, 'defect:BCIN-10478').facts).toMatchObject({ summary: null, assignee: null })
    expect(out.receipts[0].calls).toBe(9)
    expect(JSON.stringify(out.rows)).not.toContain('acc-redacted')
  }, BUDGET)

  it('fetches each given feature key by GET and adds feature rows; a failed fetch is a note only', async () => {
    const out = await read({ 'issue-BCIN-9416.json': feature('BCIN-9416') }, { features: { keys: ['BCIN-9416', 'BCVE-404'], stored: [] } })
    expect(ids(out, 'feature')).toEqual(['BCIN-9416'])
    expect(row(out, 'feature:BCIN-9416').facts).toEqual({ key: 'BCIN-9416', summary: 'Feature BCIN-9416', assignee: 'Ada Lovelace', fixVersions: ['26.12'], status: 'Done', labels: ['web'], project: 'BCIN' })
    expect(scenario.calls()).toEqual(expect.arrayContaining(['issue BCIN-9416 summary,assignee,fixVersions,status,labels,created', 'issue BCVE-404 summary,assignee,fixVersions,status,labels,created']))
    expect(out.notes.features).toEqual({ requested: 2, fetched: 1, carried: 0, failed: [{ key: 'BCVE-404', error: 'NOT_FOUND' }] })
    expect(out.receipts[0]).toMatchObject({ status: 'ok', calls: 11 })
    expect(out.quarantine).toEqual([])
    out.rows.forEach((r) => expect(validateRow(r), r.id).toEqual({ ok: true, errors: [] }))
  }, BUDGET)

  it('no feature keys: no feature calls and no feature rows', async () => {
    const out = await read()
    expect(ids(out, 'feature')).toEqual([])
    expect(out.notes.features).toEqual({ requested: 0, fetched: 0, carried: 0, failed: [] })
  }, BUDGET)
})

describe('readJira', () => {
  it('complete read: AI defects, owned-feature defects, verify and escape rows; receipt ok', async () => {
    const out = await read()
    expect(ids(out, 'defect')).toEqual([...AI_KEYS, 'BCIN-10504', 'BCIN-10631', 'BCIN-10665'].sort())
    expect(ids(out, 'verify')).toEqual(['BCIN-10478', 'BCIN-10631', 'BCIN-10776'])
    expect(ids(out, 'escape')).toHaveLength(7)
    expect(row(out, 'defect:BCIN-10504').facts).toMatchObject({ aiClaimed: false, onOwnedFeature: true, featureKeys: ['BCIN-9416'] })
    expect(row(out, 'defect:BCIN-10445').facts).toMatchObject({ aiClaimed: true, links: ['BCIN-10468', 'BCIN-9416'], featureKeys: ['BCIN-9416'] })
    expect(row(out, 'verify:BCIN-10478').facts).toMatchObject({ label: 'pass', labelDateBasis: 'changelog', reopened: false, eligible: true })
    expect(out.receipts).toHaveLength(1)
    expect(out.receipts[0]).toMatchObject({ sourceId: 'jira', status: 'ok', error: null, itemsRead: 7, calls: 9 }) // 8 + the claim-label TC-id text search
    expect(out.quarantine).toEqual([])
    expect(out.seenKeys).toEqual(AI_KEYS.map((key) => ({ key, observation: { kind: 'listed' } })))
    expect(scenario.calls().filter((c) => c.startsWith('issue')).map((c) => c.split(' ')[1]).sort()).toEqual(AI_KEYS)
    out.rows.forEach((r) => expect(validateRow(r), r.id).toEqual({ ok: true, errors: [] }))
  }, BUDGET)

  // SPEC defect-verify-auto-mode B2: ownership is read for the QA consumption team roster, and the receipt says so.
  it('reads ownership for the QA consumption team roster and records the scope on the receipt', async () => {
    const out = await read()
    const owned = scenario.calls().filter((c) => c.includes('cf[10520]'))
    expect(owned).toHaveLength(1)
    expect(owned[0]).toContain(`cf[10520] in (${CONSUMPTION_QA_OWNERS.accounts.join(', ')})`)
    expect(owned[0]).toContain('customfield_10520')
    expect(scenario.calls().some((c) => c.includes('currentUser()'))).toBe(false)
    expect(out.receipts[0].ownerScope).toEqual({ kind: 'team', name: 'QA consumption team', owners: CONSUMPTION_QA_OWNERS.accounts.length, accounts: [...CONSUMPTION_QA_OWNERS.accounts] })
  }, BUDGET)

  it('an empty roster reads only your ownership (currentUser) and says "you"', async () => {
    const out = await read({}, { owners: { name: null, accounts: [] } })
    expect(scenario.calls().some((c) => c.includes('cf[10520] = currentUser()'))).toBe(true)
    expect(out.receipts[0].ownerScope).toEqual({ kind: 'you', name: null, owners: 0 })
  }, BUDGET)

  it('missing QA Owner field: note, no owned search, ownership facts null; receipt partial', async () => {
    const out = await read({ 'fields.json': fixture('fields').filter((f) => f.name !== 'QA Owner') })
    expect(out.notes.fields).toContainEqual({ code: 'FIELD_NOT_FOUND', field: 'QA Owner' })
    expect(scenario.calls().some((c) => c.includes('currentUser()'))).toBe(false)
    expect(row(out, 'defect:BCIN-10445').facts).toMatchObject({ onOwnedFeature: null, qaOwnerSet: null })
    expect(row(out, 'verify:BCIN-10478').facts.eligible).toBe(null)
    expect(out.receipts[0].status).toBe('partial')
  }, BUDGET)

  it('pages by token until the last page', async () => {
    const issues = fixture('search-ai-p0').issues
    const out = await read({
      'search-ai-p0.json': page(issues.slice(0, 2), { isLast: false, nextPageToken: 'TOKEN-2' }),
      'search-ai-pTOKEN-2.json': page(issues.slice(2)),
    })
    expect(ids(out, 'defect')).toEqual(expect.arrayContaining(AI_KEYS))
    expect(out.receipts[0].status).toBe('ok')
  }, BUDGET)

  it('a short non-final page makes the receipt partial and never marks anything archived', async () => {
    const out = await read({ 'search-ai-p0.json': page(fixture('search-ai-p0').issues.slice(0, 2), { isLast: false }) }, { seenKeys: ['BCIN-999'] })
    expect(out.receipts[0].status).toBe('partial')
    expect(out.receipts[0].warnings).toContainEqual(expect.objectContaining({ code: 'SEARCH_INCOMPLETE', search: 'ai-label' }))
    expect(scenario.calls().some((c) => c.startsWith('issue BCIN-999'))).toBe(false)
    expect(out.seenKeys).toContainEqual({ key: 'BCIN-999', observation: { kind: 'missing-from-partial-search' } })
    expect(row(out, 'defect:BCIN-999')).toBe(undefined)
  }, BUDGET)

  it('after a complete search: a seen key not found while its project is readable → archived', async () => {
    const out = await read({ 'search-project-BCIN-p0.json': page([aiIssue('BCIN-10445')]) }, { seenKeys: ['BCIN-999', 'ZZZ-1', 'BCIN-10445'] })
    expect(row(out, 'defect:BCIN-999').facts).toMatchObject({ archived: true })
    expect(row(out, 'defect:ZZZ-1')).toBe(undefined)
    expect(out.seenKeys).toContainEqual({ key: 'BCIN-999', observation: { kind: 'missing-from-complete-search' } })
    expect(out.seenKeys).toContainEqual({ key: 'BCIN-999', observation: { kind: 'fetched', result: 'unreadable', projectReadable: true } })
    expect(out.seenKeys).toContainEqual({ key: 'ZZZ-1', observation: { kind: 'fetched', result: 'unreadable', projectReadable: false } })
    expect(out.notes.archived).toEqual([{ key: 'BCIN-999', result: 'unreadable', projectReadable: true }])
  }, BUDGET)

  it('a seen key that is still readable (e.g. created before the cutoff) is not archived', async () => {
    const out = await read({ 'issue-BCIN-5.json': { key: 'BCIN-5', fields: { labels: ['ai-filed'], created: '2026-09-01T00:00:00.000+0000' } } }, { seenKeys: ['BCIN-5'] })
    expect(row(out, 'defect:BCIN-5')).toBe(undefined)
    expect(out.seenKeys).toContainEqual({ key: 'BCIN-5', observation: { kind: 'fetched', result: 'present-with-label' } })
  }, BUDGET)

  it('malformed responses are quarantined, never crash; receipt partial', async () => {
    const bad = withFields(aiIssue('BCIN-10776'), { labels: 'ai-discovered' })
    const issues = fixture('search-ai-p0').issues.map((i) => (i.key === 'BCIN-10776' ? bad : i))
    const out = await read({ 'search-ai-p0.json': page(issues), 'search-linked-p0.raw': '<html>proxy error</html>' })
    expect(out.quarantine).toContainEqual(expect.objectContaining({ ref: 'jira:BCIN-10776', reason: 'BAD_LABELS' }))
    expect(out.quarantine).toContainEqual(expect.objectContaining({ ref: 'jira:search:owned-linked', reason: 'MALFORMED' }))
    expect(row(out, 'defect:BCIN-10776')).toBe(undefined)
    expect(out.receipts[0].status).toBe('partial')
  }, BUDGET)

  it('a failed changelog read keeps the rows (label date from resolutiondate) and makes the receipt partial', async () => {
    const out = await read({ 'issue-BCIN-10478.exit': '5' })
    expect(row(out, 'verify:BCIN-10478').facts).toMatchObject({ labelDateBasis: 'resolutiondate', reopened: null })
    expect(out.receipts[0].status).toBe('partial')
  }, BUDGET)

  it('a truncated embedded changelog is re-read from the paged changelog endpoint', async () => {
    const recorded = fixture('issue-BCIN-10478')
    const histories = recorded.changelog.histories
    const out = await read({
      'issue-BCIN-10478.json': { ...recorded, changelog: { ...recorded.changelog, total: 150, histories: histories.slice(0, 1) } },
      'changelog-BCIN-10478-0.json': { startAt: 0, total: histories.length, isLast: false, values: histories.slice(0, 2) },
      'changelog-BCIN-10478-2.json': { startAt: 2, total: histories.length, isLast: true, values: histories.slice(2) },
    })
    expect(scenario.calls().filter((c) => c.startsWith('changelog'))).toEqual(['changelog BCIN-10478 0', 'changelog BCIN-10478 2'])
    expect(row(out, 'verify:BCIN-10478').facts).toMatchObject({ labelDateBasis: 'changelog', labelAt: '2026-10-27T21:43:48.665-0400' })
    expect(out.receipts[0].status).toBe('ok')
  }, BUDGET)

  it.each([
    ['auth failure on field discovery', { 'fields.exit': '3' }, 'AUTH'],
    ['network failure on the AI-label search', { 'search-ai-p0.exit': '6' }, 'NETWORK'],
  ])('%s → error receipt with the code only, no rows, no throw', async (_name, overrides, code) => {
    const out = await read(overrides, { seenKeys: ['BCIN-999'] })
    expect(out.rows).toEqual([])
    expect(out.receipts).toEqual([expect.objectContaining({ sourceId: 'jira', status: 'error', error: code })])
    expect(out.seenKeys).toEqual([{ key: 'BCIN-999', observation: { kind: 'search-failed' } }])
  }, BUDGET)
})
