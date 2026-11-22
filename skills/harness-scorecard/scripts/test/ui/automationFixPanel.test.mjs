// @vitest-environment jsdom
// The Automation fix tab renders for real into jsdom (SPEC-verify-areview-cost §4.3, D3, D7): its tab,
// the Fixes section (four fix metrics, the proposal-only count with its reasons, the fix episodes)
// and Cost by step, from a real /api/functions body.
import { afterEach, describe, expect, it } from 'vitest'
import { apiResponse } from '../../lib/ui/api.mjs'
import { functionPanel, overviewCards, renderTabs } from '../../../ui/js/render/fnPanel.js'
import { renderQueue } from '../../../ui/js/render/queue.js'
import { reviewQueue } from '../../lib/queue/reviewQueue.mjs'

const source = (ref = 't', kind = 't') => ({ kind, ref, hash: null, readAt: '2026-11-16T00:00:00Z' })
const row = (lane, id, date, facts, extra = {}) => ({ id: `${lane}:${id}`, lane, date, project: 'BCIN', view: null, job: 'JOB', model: null, source: source(), facts, corrections: [], verdictOverride: null, ...extra })
const receipts = ['jira', 'github', 'qa-wdio-fix-jobs', 'areview-fix', 'usage']
  .map((sourceId) => ({ sourceId, status: 'ok', startedAt: 'a', finishedAt: '2026-11-16T00:00:00Z', itemsRead: 1, itemsExpected: null, quarantined: [], warnings: [], error: null }))
const FIX_DIR = 'automation-review/afternoon/2026-11-21_0100/handoff/fix/tc-g'
const rows = [
  row('fix', 'direct:A_01:2026-11-10', '2026-11-10', { origin: 'direct', tc: 'A_01', step: 'merged', outcome: 'green', pr: 'o/r#1', prs: ['o/r#1'], prSource: 'github-match' }),
  row('fix', 'areview:J_01:2026-11-21', '2026-11-21', { origin: 'areview', tc: 'J_01', step: 'handed', outcome: 'open', pr: null, prs: [], disposition: 'proposal-only', proposalReasonGiven: true },
    { source: source(FIX_DIR, 'areview-fix'), corrections: [{ id: 'c1', rowId: 'x', field: 'facts.proposalReasonGiven', to: true, reason: 'needs a <product> decision', actor: 'owner', at: '2026-11-25T00:00:00Z' }] }),
  row('session-usage', 'claude:s1', '2026-11-21', { runtime: 'claude', sessionId: 's1', status: 'reported', costUsd: 2, activeMs: 60000,
    runs: [{ skill: 'automation-review-fix', runDir: FIX_DIR }], attribution: { class: 'single', rowIds: [], features: [] } }),
]
const functions = apiResponse('/api/functions', new URLSearchParams(), { rows, receipts }, '2026-11-30').body.functions
const fn = functions.find((f) => f.id === 'automation-fix')
const mount = (html) => { document.body.innerHTML = html; return document.body }

afterEach(() => { document.body.innerHTML = '' })

describe('Automation fix tab (jsdom)', () => {
  it('is a tab right after Automation review', () => {
    const tabs = [...mount(renderTabs('automation-fix')).querySelectorAll('[role="tab"]')].map((t) => t.textContent)
    expect(tabs.indexOf('Automation fix')).toBe(tabs.indexOf('Automation review') + 1)
    expect(document.querySelector('#tab-automation-fix').getAttribute('aria-selected')).toBe('true')
  })

  it('shows a Fixes section with the four fix metrics', () => {
    const body = mount(functionPanel(fn))
    const section = [...body.querySelectorAll('section.section')].find((s) => s.querySelector('h2')?.textContent === 'Fixes')
    expect(section).toBeTruthy()
    expect([...section.querySelectorAll('.tile-head span:first-child')].map((s) => s.textContent)).toEqual(['fix.success', 'fix.precision', 'fix.false-fix', 'fix.unauthorized'])
    expect(section.textContent).toContain('1 proposal only')
  })

  it('the counts row reads attempted, PRs opened, merged and proposal only by origin, with the reason beside the proposal count', () => {
    const items = [...mount(functionPanel(fn)).querySelectorAll('.intro .fn-count')]
    const text = (el, sel) => el.querySelector(sel).textContent
    expect(items.map((c) => text(c, 'dt'))).toEqual(['TC fixes attempted', 'PRs opened (one PR can fix several TCs)', 'TC fixes merged', 'Proposal only'])
    expect(items.map((c) => text(c, 'dd'))).toEqual(['2', '1', '1', '1'])
    expect(text(items[0], '.fn-count-sub')).toBe('direct 1 · automation-review 1')
    expect(text(items[3], '.fn-count-sub')).toContain('J_01: needs a <product> decision')
  })

  it('lists the fix episodes: origin, ending, PR (matched by GitHub), outcome and the proposal reason', () => {
    const table = mount(functionPanel(fn)).querySelector('table.fix-table')
    const cells = [...table.querySelectorAll('tbody tr')].map((tr) => tr.textContent.replace(/\s+/g, ' ').trim())
    expect(cells[0]).toContain('J_01')
    expect(cells[0]).toContain('proposal only')
    expect(cells[0]).toContain('needs a <product> decision')
    expect(cells[1]).toContain('o/r#1')
    expect(cells[1]).toContain('matched by GitHub')
    expect(table.innerHTML).not.toContain('<product>')
  })

  it('shows Cost by step and an Overview card', () => {
    expect(mount(functionPanel(fn)).textContent).toContain('Cost by step')
    const card = [...mount(overviewCards(functions)).querySelectorAll('.fn-card')].find((c) => c.querySelector('h3').textContent === 'Automation fix')
    expect(card.querySelector('.fn-headline').textContent).toContain('Fixes that stayed green')
  })
})

describe('Needs your input: the proposal-only card (jsdom, D7)', () => {
  it('asks why, with a required free-text box and one Save reason button', () => {
    const open = { ...rows[1], facts: { ...rows[1].facts, proposalReasonGiven: undefined }, corrections: [] }
    const body = mount(renderQueue(reviewQueue([open])))
    const item = body.querySelector('[data-item-id="fix-proposal:fix:areview:J_01:2026-11-21"]')
    expect(item.querySelector('.stage-tag').textContent).toBe('Fix: proposal only')
    expect(item.querySelector('.queue-question').textContent).toBe('Why was this fix only a proposal?')
    expect(item.querySelector('textarea[required]')).toBeTruthy()
    expect(item.querySelector('label.queue-reason').textContent).toContain('Why (required)')
    expect([...item.querySelectorAll('button[data-answer]')].map((b) => b.textContent)).toEqual(['Save reason'])
  })
})
