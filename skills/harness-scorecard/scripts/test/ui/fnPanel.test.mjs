// The function tab layout (SPEC-nft-tab-layout L1): the New feature test tab's section order, and every other
// tab's panel HTML unchanged. The golden files under __snapshots__/fnPanel/ were written from the code before the
// per-tab layout existed, from the fixed fixtures below; they prove those tabs render byte for byte as before.
// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { apiResponse } from '../../lib/ui/api.mjs'
import { functionPanel } from '../../../ui/js/render/fnPanel.js'
import { formalLedger } from './formalLedger.mjs'
import { recStep, recordRow } from './recordRows.mjs'

const source = { kind: 't', ref: 't', hash: null, readAt: '2026-11-16T00:00:00Z' }
const row = (lane, id, date, facts, extra = {}) => ({ id: `${lane}:${id}`, lane, date, project: 'BCIN', view: null, job: null, model: null, source, facts, corrections: [], verdictOverride: null, ...extra })
const defect = (key, facts) => row('defect', key, '2026-11-12', {
  labels: ['ai-discovered'], regression: 'new-feature', workflow: 'qa-test-run', workflowBasis: 'run', tcIds: [], featureKeys: ['BCIN-9416'], status: 'To Do',
  resolution: null, created: '2026-11-12T01:00:00.000-0400', ...facts,
})
const record = (skill, taskType, key, steps) => recordRow({ skill, taskType, runDir: `${skill}/${key}/20261121T0100Z-claude`, taskId: key, steps, context: { jira_key: key, session_id: `s-${key}`, runtime: 'claude' } })
const rows = [
  defect('BCIN-31', { summary: 'Export', assignee: 'Ann Lee', fixVersions: ['26.04'], escapeFeature: 'BCIN-9416', escapeState: 'ai-found' }),
  defect('BCIN-32', { regression: 'yes', workflow: 'pipeline', workflowBasis: 'pipeline-tc', tcIds: ['BCIN-9416_12'] }),
  defect('BCIN-33', { regression: null, workflow: 'pipeline', workflowBasis: null, tcIds: [] }),
  row('verify', 'BCIN-31', '2026-11-13', { label: 'pass', labelAt: '2026-11-13T02:00:00.000Z', labelDateBasis: 'changelog', reopened: false, eligible: true, featureKeys: ['BCIN-9416'] }),
  row('fix', 'direct:A_01:2026-11-10', '2026-11-10', { origin: 'direct', tc: 'A_01', step: 'merged', outcome: 'green', pr: 'o/r#1', prs: ['o/r#1'], prSource: 'github-match' }),
  record('defect-verify', 'defect_verification', 'BCIN-31', [recStep('read-ticket', 0.25), recStep('(not recorded)', 1.5, { ai: null, wall: null })]),
  record('automation-review', 'review_run', 'R-1', [recStep('gather', 0.5), recStep('judge', 1)]),
  record('qa-wdio-fix-jobs', 'fix_job', 'A_01', [recStep('agent', 0.75)]),
]
const ledger = (() => {
  const formal = formalLedger(rows)
  const ok = (sourceId) => ({ sourceId, status: 'ok', startedAt: 'a', finishedAt: '2026-11-16T00:00:00Z', itemsRead: 1, itemsExpected: null, quarantined: [], warnings: [], error: null })
  const more = ['grok-summary-json', 'grok-hand-report', 'grok-fix-artifacts', 'jira', 'github', 'qa-test-plan', 'qa-test-run', 'qa-wdio-fix-jobs', 'qa-wdio-author', 'areview-fix']
  return { rows: formal.rows, receipts: [...formal.receipts, ...more.map(ok)] }
})()
const get = (path) => apiResponse(path, new URLSearchParams(), ledger, '2026-11-30').body
const functions = get('/api/functions').functions
const fn = (id) => functions.find((f) => f.id === id)

// The golden captures the lists loaded while metric drills still show their loading placeholders.
const OTHER_TABS = {
  'automation-review': () => ({ untagged: get('/api/untagged'), aiDefects: get('/api/ai-defects') }),
  'automation-fix': () => ({}),
  'defect-verify': () => ({ verified: get('/api/verified') }),
  'formal-verification': () => ({}),
}

describe('other tabs keep their panel HTML (L1)', () => {
  it.each(Object.keys(OTHER_TABS))('%s renders byte for byte as before the per-tab layout', async (id) => {
    await expect(functionPanel(fn(id), OTHER_TABS[id]())).toMatchFileSnapshot(`__snapshots__/fnPanel/${id}.html`)
  })
  it.each(Object.keys(OTHER_TABS))('%s renders byte for byte with no extras loaded yet', async (id) => {
    await expect(functionPanel(fn(id))).toMatchFileSnapshot(`__snapshots__/fnPanel/${id}.bare.html`)
  })

  it('Automation review renders its metric drills after their extras load', () => {
    const extras = { ...OTHER_TABS['automation-review'](), drills: get('/api/areview-drills') }
    const html = functionPanel(fn('automation-review'), extras)
    expect(html).toContain('class="mdrill"')
    expect(html).toContain('data-fold="drill|defect.count|(no pipeline TC)"')
    expect(html).not.toContain('mdrill-wait')
  })
})

const nft = fn('new-feature-test')
const nftExtras = () => ({ features: get('/api/features'), aiDefects: get('/api/ai-defects') })
const mount = (html) => { document.body.innerHTML = html; return document.body }
const headings = (body, tag) => [...body.querySelectorAll(tag)].map((h) => h.textContent.replace(/\s+/g, ' ').trim())

describe('New feature test section order (L1)', () => {
  it('the h2 order is the L1 list, ending with the New-feature defects and their count', () => {
    const body = mount(functionPanel(nft, nftExtras()))
    const n = get('/api/ai-defects').newFeature.length
    expect(n).toBe(1)
    expect(headings(body, 'h2')).toEqual([
      'Test plan', 'Test run', 'Exploration', 'Automation', 'Cost · time · model', 'Cost by step',
      'By feature', 'Escapes', `New-feature defects found by AI (${n})`,
    ])
  })
  it('the Test run section holds its tiles only; the defects list is its own section with one heading', () => {
    const body = mount(functionPanel(nft, nftExtras()))
    const run = body.querySelector('[aria-labelledby="h-new-feature-test-1"]')
    expect(run.querySelector('.tile-grid')).not.toBeNull()
    expect(run.querySelector('.ai-defects, #ai-new-feature, table')).toBeNull()
    const list = body.querySelector('section[aria-labelledby="h-ai-new-feature"]')
    expect(list.querySelector('h2#h-ai-new-feature')).not.toBeNull()
    expect(list.querySelectorAll('h2, h3')).toHaveLength(1)
    expect(list.querySelector('table[aria-labelledby="h-ai-new-feature"]')).not.toBeNull()
    expect(body.lastElementChild).toBe(list)
  })
  it('before the defects list loads, the tab renders nothing for it', () => {
    const body = mount(functionPanel(nft, { features: get('/api/features') }))
    expect(body.querySelector('#h-ai-new-feature')).toBeNull()
    expect(headings(body, 'h2').at(-1)).toBe('Escapes')
  })
})
