import { describe, it, expect } from 'vitest'
import { JSDOM } from 'jsdom'
import { renderDashboard } from '../../benchmarks/qa-plan-v2/dashboard.mjs'

const BENCHMARK = {
  per_phase: {
    phases: ['phase3', 'phase4a'],
    cases: ['BCIN-7289'],
    matrix: {
      'BCIN-7289': {
        'phase3': { pass_rate: 0.8, duration_ms: 1000 },
        'phase4a': { pass_rate: 1.0, duration_ms: 2000 },
      },
    },
    artifact_links: {},
  },
  metadata: { skill_name: 'qa-plan-orchestrator', timestamp: '2026-04-19' },
}

async function makeDoc() {
  const html = renderDashboard(BENCHMARK)
  const dom = new JSDOM(html, { runScripts: 'dangerously' })
  dom.window.Element.prototype.scrollIntoView = () => {}
  // DOMContentLoaded fires async in JSDOM — wait one tick for handlers to attach
  await new Promise(resolve => setTimeout(resolve, 0))
  return dom.window.document
}

describe('Dashboard Event Delegation', () => {
  it('tab buttons have no inline onclick', async () => {
    const doc = await makeDoc()
    const buttons = [...doc.querySelectorAll('nav.tabs button[data-tab]')]
    expect(buttons.length).toBeGreaterThan(0)
    for (const btn of buttons) {
      expect(btn.getAttribute('onclick')).toBeNull()
    }
  })

  it('clicking a tab button shows its panel via event delegation', async () => {
    const doc = await makeDoc()
    const timingBtn = doc.querySelector('nav.tabs button[data-tab="timing"]')
    expect(timingBtn).toBeTruthy()
    timingBtn.click()
    const timingPanel = doc.getElementById('tab-timing')
    expect(timingPanel.style.display).toBe('block')
  })

  it('heatmap cells have no inline onclick', async () => {
    const doc = await makeDoc()
    const cells = [...doc.querySelectorAll('td.cell, a.cell')]
    expect(cells.length).toBeGreaterThan(0)
    for (const cell of cells) {
      expect(cell.getAttribute('onclick')).toBeNull()
    }
  })

  it('clicking a heatmap cell shows its detail panel via event delegation', async () => {
    const doc = await makeDoc()
    const cell = doc.querySelector('[data-case="BCIN-7289"][data-phase="phase3"]')
    expect(cell).toBeTruthy()
    expect(cell.getAttribute('onclick')).toBeNull()
    cell.click()
    const detail = doc.getElementById('detail-BCIN-7289-phase3')
    expect(detail.style.display).toBe('block')
  })
})
