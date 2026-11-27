// @vitest-environment jsdom
// The Defect verify tab's cost layout (SPEC defect-verify-auto-mode C1-C4, C6-C8), rendered for real into jsdom
// from a real /api/functions body (records built by the real defect-verify builders). Other tabs keep theirs.
import { afterEach, describe, expect, it } from 'vitest'
import { apiResponse } from '../../lib/ui/api.mjs'
import { receipt } from '../metrics/taskMetricFixtures.mjs'
import { functionPanel } from '../../../ui/js/render/fnPanel.js'
import { costBlock, modelChipText } from '../../../ui/js/render/fnCost.js'
import { costStepsSection } from '../../../ui/js/render/fnCostSteps.js'
import { defectVerifyRows } from './defectVerifyFixtures.mjs'
import { recStep, recordRow } from './recordRows.mjs'

const AS_OF = '2026-11-30'
const ledger = { rows: defectVerifyRows, receipts: ['taskmetrics', 'jira', 'usage'].map((id) => receipt(id)) }
const fnOf = (id, l = ledger) => apiResponse('/api/functions', new URLSearchParams(), l, AS_OF).body.functions.find((f) => f.id === id)
const dv = fnOf('defect-verify')
const mount = (html) => { document.body.innerHTML = `<main>${html}</main>`; return document.body }
const text = (el) => el?.textContent.replace(/\s+/g, ' ').trim() ?? ''
afterEach(() => { document.body.innerHTML = '' })

describe('Defect verify: Cost · time · model block', () => {
  it('C1: the totals strip is compact (stat-row-mini); other tabs keep the full strip', () => {
    expect(mount(costBlock(dv)).querySelector('.stat-row.stat-row-mini')).not.toBeNull()
    expect(mount(costBlock(fnOf('new-feature-test'))).querySelector('.stat-row-mini')).toBeNull()
  })

  it('C3: the Spend stat names how many tickets it covers', () => {
    const spend = [...mount(costBlock(dv)).querySelectorAll('.stat')].find((s) => s.querySelector('.stat-label').textContent === 'Spend')
    expect(text(spend.querySelector('.spend-tickets'))).toBe(`${dv.defectVerify.defects.filter((d) => d.key).length} tickets`)
  })

  it('C4: "Tickets behind this (n)" holds the Cost by defect → run → stage table; no Sessions / Records list', () => {
    const root = mount(costBlock(dv))
    const details = root.querySelector('details.dv-tickets')
    expect(text(details.querySelector('summary'))).toBe(`Tickets behind this (${dv.defectVerify.defects.filter((d) => d.key).length})`)
    expect(details.querySelector('table.dv-table')).not.toBeNull()
    expect(root.textContent).not.toContain('Sessions behind this')
    expect(root.textContent).not.toContain('Records behind this')
  })
})

describe('C2: model chips with thinking effort', () => {
  it('a model with efforts reads "model · effort"; without, the model alone', () => {
    expect(modelChipText({ model: 'claude-opus-5-5', efforts: ['high'] })).toBe('claude-opus-5-5 · high')
    expect(modelChipText({ model: 'claude-opus-5-5', efforts: ['high', 'medium'] })).toBe('claude-opus-5-5 · high, medium')
    expect(modelChipText({ model: 'claude-opus-5-5', efforts: [] })).toBe('claude-opus-5-5')
  })

  it('the Defect verify Models stat shows the effort its steps record', () => {
    const rec = recordRow({ skill: 'defect-verify', taskType: 'defect_verification', runDir: 'defect-verify/BCIN-9/20261124T0100Z-claude', taskId: 'BCIN-9', context: { jira_key: 'BCIN-9' },
      steps: [recStep('read-ticket', 0.1, { model: 'claude-opus-5-5', effort: 'high' })] })
    const fn = fnOf('defect-verify', { ...ledger, rows: [...defectVerifyRows, rec] })
    const models = [...mount(costBlock(fn)).querySelectorAll('.stat')].find((s) => s.querySelector('.stat-label').textContent === 'Models')
    expect(text(models)).toContain('claude-opus-5-5 · high')
  })
})

describe('C6, C7: Cost by step on Defect verify', () => {
  const steps = [recStep('read-ticket', 0.1, { model: 'claude-opus-5-5', effort: 'high' }), recStep('verdict', 0.2)]
  const row = (key, n) => recordRow({ skill: 'defect-verify', taskType: 'defect_verification', runDir: `defect-verify/${key}/2026112${n}T0100Z-claude`, taskId: key, context: { jira_key: key }, steps })
  const fn = fnOf('defect-verify', { ...ledger, rows: [row('BCIN-1', 1), row('BCIN-2', 2)] })

  it('each step row shows its model and effort, and expands into one row per ticket with its own', () => {
    const root = mount(costStepsSection(fn, {}))
    const heads = [...root.querySelectorAll('.cost-steps-table thead th')].map((th) => th.textContent)
    expect(heads).toEqual(['Step', 'Runs', 'Tokens', 'USD', 'AI time', 'Wall', 'Gate wait', 'Model · effort'])
    const read = root.querySelector('tbody.cs-step[data-step="read-ticket"]')
    expect(text(read.querySelector('tr.cs-step-row td:last-child'))).toBe('claude-opus-5-5 · high')
    const tickets = [...read.querySelectorAll('tr.cs-ticket-row')]
    expect(tickets.map((tr) => text(tr.querySelector('th')))).toEqual(['BCIN-1', 'BCIN-2'])
    expect(tickets[0].querySelector('a.jira-link').getAttribute('href')).toContain('BCIN-1')
    expect(read.querySelector('input.cs-pick')).not.toBeNull()
  })

  it('a step with no model or effort says "not recorded"', () => {
    const bare = recordRow({ skill: 'defect-verify', taskType: 'defect_verification', runDir: 'defect-verify/BCIN-3/20261123T0100Z-codex', taskId: 'BCIN-3', context: { jira_key: 'BCIN-3' }, steps: [recStep('comment', 0.1)] })
    const noModel = { ...bare, model: null }
    const root = mount(costStepsSection(fnOf('defect-verify', { ...ledger, rows: [noModel] }), {}))
    expect(text(root.querySelector('tbody.cs-step tr.cs-step-row td:last-child'))).toBe('not recorded')
  })

  it('C7: no Runs table on Defect verify; another tab keeps it', () => {
    expect(mount(costStepsSection(fn, {})).querySelector('.cost-runs-table')).toBeNull()
    const other = { ...fn, id: 'automation-fix', costSteps: { ...fn.costSteps, steps: fn.costSteps.steps.map(({ tickets, ...s }) => s) } }
    expect(mount(costStepsSection(other, {})).querySelector('.cost-runs-table')).not.toBeNull()
  })
})

describe('C8: Defect verify tab order', () => {
  it('intro and Verify tiles, Cost · time · model (with Tickets behind this), Cost by step, then AI-verified defects last', () => {
    const html = functionPanel(dv, { verified: { defects: [] } })
    const at = (needle) => html.indexOf(needle)
    expect(at('h-defect-verify-0')).toBeGreaterThan(at('class="fn-counts"'))
    expect(at('id="h-defect-verify-cost"')).toBeGreaterThan(at('h-defect-verify-0'))
    expect(at('Tickets behind this')).toBeGreaterThan(at('id="h-defect-verify-cost"'))
    expect(at('id="h-defect-verify-cost-steps"')).toBeGreaterThan(at('Tickets behind this'))
    expect(at('id="h-defect-verified"')).toBeGreaterThan(at('id="h-defect-verify-cost-steps"'))
    expect(html.match(/id="h-defect-drilldown"/g)).toHaveLength(1)
  })
})

// Owner 2026-11-27: Turnaround is mini on the Defect verify tab, like the totals strip.
describe('defect verify tab: compact turnaround', () => {
  it('the turnaround list carries turnaround-mini', async () => {
    const { functionPanel } = await import('../../../ui/js/render/fnPanel.js')
    const { apiResponse } = await import('../../lib/ui/api.mjs')
    const fn = apiResponse('/api/functions', new URLSearchParams(), { rows: [], receipts: [] }, '2026-11-30').body.functions.find((f) => f.id === 'defect-verify')
    expect(functionPanel(fn)).toContain('class="turnaround turnaround-mini"')
  })
})
