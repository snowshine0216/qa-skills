// Function tabs over real API bodies (SPEC-nft-authentic §4.7-4.8): the Jira columns, filters and
// sorts on every defect and feature table, the leaked count, escapes by feature, the new labels.
import { describe, expect, it } from 'vitest'
import { apiResponse } from '../../lib/ui/api.mjs'
import { functionPanel, overviewCards } from '../../../ui/js/render/fnPanel.js'
import { renderQueue } from '../../../ui/js/render/queue.js'
import { DEFAULT_STATE, searchFromState, stateFromSearch, urlFor } from '../../../ui/js/state.js'

const source = { kind: 't', ref: 't', hash: null, readAt: '2026-11-16T00:00:00Z' }
const row = (lane, id, date, facts, extra = {}) => ({ id: `${lane}:${id}`, lane, date, project: 'BCIN', view: null, job: null, model: null, source, facts, corrections: [], verdictOverride: null, ...extra })
const receipts = ['grok-summary-json', 'grok-hand-report', 'grok-fix-artifacts', 'jira', 'github', 'qa-test-plan', 'qa-test-run', 'qa-wdio-fix-jobs', 'qa-wdio-author', 'usage']
  .map((sourceId) => ({ sourceId, status: 'ok', startedAt: 'a', finishedAt: '2026-11-16T00:00:00Z', itemsRead: 1, itemsExpected: null, quarantined: [], warnings: [], error: null }))
const defect = (key, facts) => row('defect', key, '2026-11-12', {
  labels: [], regression: 'new-feature', workflow: 'qa-test-run', workflowBasis: 'run', tcIds: [], featureKeys: ['BCIN-9416'], status: 'To Do',
  resolution: null, created: '2026-11-12T01:00:00.000-0400', ...facts,
})
const rows = [
  defect('BCIN-31', { labels: ['ai-discovered', 'web'], summary: 'Export <img src=x onerror=alert(1)>', assignee: 'Ann Lee', fixVersions: ['26.04'], escapeFeature: 'BCIN-9416', escapeState: 'ai-found' }),
  defect('BCIN-32', { labels: ['ai-discovered', 'ios'], summary: 'Crash on open', fixVersions: ['26.10'], escapeFeature: 'BCIN-9416', escapeState: 'confirmed', missedAt: 'plan' }),
  defect('BCIN-33', { escapeFeature: 'BCIN-9416', escapeState: 'confirmed', missedAt: 'filing' }),
  defect('BCIN-10818', { labels: ['ai-filed'], regression: null, workflow: 'other', workflowBasis: null, featureKeys: [] }),
  row('verify', 'BCIN-31', '2026-11-13', { label: 'pass', labelAt: '2026-11-13T02:00:00.000Z', labelDateBasis: 'changelog', reopened: false, eligible: true, featureKeys: ['BCIN-9416'] }),
  row('plan-scenario', 'BCIN-9416:plan', '2026-11-01', { kind: 'plan', status: 'approved', key: 'BCIN-9416', freezeProvenance: 'rebuilt-from-transcript' }),
  row('feature', 'BCIN-9416', '2026-10-01', { key: 'BCIN-9416', summary: 'Report <export>', assignee: 'Bo Chen', fixVersions: ['26.04'], status: 'In Progress', labels: ['web'], project: 'BCIN' }),
]
const get = (path) => apiResponse(path, new URLSearchParams(), { rows, receipts }, '2026-11-30').body
const functions = get('/api/functions').functions
const fn = (id) => functions.find((f) => f.id === id)
const nftExtras = { features: get('/api/features'), aiDefects: get('/api/ai-defects') }
const columnsOf = (html, table) => [...html.matchAll(new RegExp(`data-sort-table="${table}" data-sort-column="(\\w+)"`, 'g'))].map((m) => m[1])
const JIRA = ['summary', 'project', 'release', 'assignee', 'status', 'labels']

describe('every defect and feature table gets the Jira columns, filters and sorts (§4.8)', () => {
  const nft = functionPanel(fn('new-feature-test'), nftExtras)
  const automation = functionPanel(fn('automation-review'), { untagged: get('/api/untagged'), aiDefects: get('/api/ai-defects'), pipelines: get('/api/pipelines') })
  const rtt = functionPanel(fn('rtt-verify'), { verified: get('/api/verified') })

  it.each([
    ['ai-new-feature', () => nft, ['created', 'linkedBy', 'feature']],
    ['escapes', () => nft, ['feature', 'created', 'missedAt', 'code', 'customer', 'labelInJira', 'reason']],
    ['features', () => nft, ['planRecall', 'runPrecision', 'authorMerged', 'contractCoverage', 'aiFoundReal', 'leaked', 'escapeRecall', 'customerEscapes', 'spend', 'activeTime', 'models']],
    ['untagged', () => automation, ['created', 'tcLink', 'feature']],
    ['verified', () => rtt, ['resolved', 'verified', 'result', 'outcome', 'feature']],
  ])('%s: key, the six Jira columns, then its own columns', (table, html, own) => {
    expect(columnsOf(html(), table)).toEqual(['key', ...JIRA, ...own])
  })

  it('defect tables filter by Feature as well; the feature table does not', () => {
    expect(nft).toContain('data-table="ai-new-feature" data-column="feature"')
    expect(nft).toContain('data-table="escapes" data-column="labels"')
    expect(nft).not.toContain('data-table="features" data-column="feature"')
    expect(nft).toContain('data-table="features" data-column="assignee"')
  })

  it('table state applies: the label filter and the sort survive into the HTML', () => {
    const html = functionPanel(fn('new-feature-test'), nftExtras, { filters: { escapes: { release: '26.10' } }, sorts: { escapes: { column: 'key', dir: 'desc' } } })
    expect(html).toMatch(/aria-labelledby="h-escape-list"[\s\S]*?1 of 2 shown|1 of 2 shown[\s\S]*?aria-labelledby="h-escape-list"/)
    expect(html).toContain('data-sort-table="escapes" data-sort-column="key">Defect ▼</button>')
  })

  it('Jira text is escaped on every table', () => {
    expect(nft).not.toContain('<img src=x')
    expect(nft).toContain('Export &lt;img src=x onerror=alert(1)&gt;')
    expect(nft).toContain('Report &lt;export&gt;')
  })
})

describe('escapes beside AI-found defects (§4.7)', () => {
  it('the New-feature defects leaked count sits right after the AI-found count, on the tab and the Overview card', () => {
    const tab = functionPanel(fn('new-feature-test'))
    const leakedAt = tab.indexOf('New-feature defects leaked')
    expect(leakedAt).toBeGreaterThan(tab.indexOf('New-feature defects found by AI'))
    expect(tab).toContain('confirmed escapes · plan 1 · run 0 · other 1')
    expect(overviewCards(functions)).toMatch(/New-feature defects leaked<\/dt><dd>2<\/dd>/)
  })

  it('by feature shows AI-found real, Leaked, Escape recall and Customer escapes, with a rebuilt chip on the plan recall', () => {
    const html = functionPanel(fn('new-feature-test'), nftExtras)
    ;['AI-found real', 'Leaked', 'Escape recall', 'Customer escapes'].forEach((label) => expect(html).toContain(`>${label}</button>`))
    expect(html).toMatch(/class="num tone-text-fail">2</)
  })

  it('the rebuilt chip sits in the row of the rebuilt feature only, not in a row with no provenance', () => {
    const rebuilt = nftExtras.features.features.find((f) => f.key === 'BCIN-9416')
    expect(rebuilt.freezeProvenance).toBe('rebuilt-from-transcript')
    const normal = { ...rebuilt, key: 'BCIN-7777', freezeProvenance: null }
    const features = { ...nftExtras.features, features: [rebuilt, normal] }
    const html = functionPanel(fn('new-feature-test'), { ...nftExtras, features })
    const featureRows = html.split('id="h-by-feature"')[1].split('<tr').slice(1)
    const rowOf = (key) => featureRows.find((r) => r.includes(`data-filter-value="${key}"`))
    const CHIP = '<span class="chip chip-block">rebuilt</span>'
    expect(rowOf('BCIN-9416')).toContain(CHIP)
    expect(rowOf('BCIN-7777')).toBeDefined()
    expect(rowOf('BCIN-7777')).not.toContain(CHIP)
    expect(html.split(CHIP)).toHaveLength(2)
  })

  it('the run recall and customer escape labels are renamed', () => {
    const html = functionPanel(fn('new-feature-test'))
    expect(html).toContain('Defects the run caught (of those it could catch)')
    expect(html).not.toContain('Expected defects the run found')
    expect(html).toMatch(/<span>escape\.rate<\/span>[\s\S]*?<h3>Customer escapes<\/h3>/)
  })
})

describe('table state in the URL', () => {
  it('tf and ts sit beside the span, filters and the open tab', () => {
    const state = { ...stateFromSearch('?range=30d&feature=BCIN-9416'), tf: 'escapes.labels:web', ts: 'escapes.key:desc' }
    expect(urlFor('/', state, '#new-feature-test')).toBe('/?range=30d&feature=BCIN-9416&tf=escapes.labels%3Aweb&ts=escapes.key%3Adesc#new-feature-test')
    expect(stateFromSearch(searchFromState(state))).toMatchObject({ range: '30d', feature: 'BCIN-9416', tf: 'escapes.labels:web', ts: 'escapes.key:desc' })
    expect(DEFAULT_STATE).toMatchObject({ tf: '', ts: '' })
  })
})

describe('Needs your input: run finding cards', () => {
  it('a finding-verdict card is labelled Run finding, not its raw kind', () => {
    const item = { id: 'finding-verdict:run-finding:x', kind: 'finding-verdict', rowId: 'run-finding:x', title: 'BCIN-9416 r1 F1', question: 'Is this finding real?', detail: 'd', answers: [{ id: 'real', label: 'Real' }] }
    const html = renderQueue([item])
    expect(html).toContain('<span class="stage-tag">Run finding</span>')
    expect(html).not.toContain('>finding-verdict<')
  })
})
