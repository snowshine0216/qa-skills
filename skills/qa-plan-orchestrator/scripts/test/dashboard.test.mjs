import { describe, it, expect, beforeEach, vi } from 'vitest'
import { JSDOM } from 'jsdom'
import { renderDashboard } from '../../benchmarks/qa-plan-v2/dashboard.mjs'

describe('Dashboard Event Delegation', () => {
  let dom, document, window

  beforeEach(() => {
    const html = renderDashboard({
      per_phase: {
        phases: ['phase3', 'phase4a'],
        cases: ['BCIN-7289'],
        matrix: {
          'BCIN-7289': {
            'phase3': { pass_rate: 0.8, duration_ms: 1000 },
            'phase4a': { pass_rate: 1.0, duration_ms: 2000 }
          }
        }
      },
      metadata: { skill_name: 'qa-plan-orchestrator', timestamp: '2026-04-19' }
    })

    dom = new JSDOM(html, { runScripts: 'dangerously' })
    document = dom.window.document
    window = dom.window

    // Mock scrollIntoView
    dom.window.Element.prototype.scrollIntoView = vi.fn()
  })

  it('should handle tab clicks via event delegation', () => {
    const tabButton = document.querySelector('nav.tabs button[data-tab="timing"]')
    expect(tabButton).toBeTruthy()
    expect(tabButton.getAttribute('onclick')).toBeNull()

    // Simulate click
    tabButton.click()

    // Verify tab switch worked
    const timingPanel = document.getElementById('tab-timing')
    expect(timingPanel.style.display).toBe('block')
  })

  it('should handle heatmap cell clicks via event delegation', () => {
    const cell = document.querySelector('td.cell[data-case="BCIN-7289"][data-phase="phase3"]')
    expect(cell).toBeTruthy()
    expect(cell.getAttribute('onclick')).toBeNull()

    // Simulate click
    cell.click()

    // Verify detail panel opened
    const detail = document.getElementById('detail-BCIN-7289-phase3')
    expect(detail.style.display).toBe('block')
  })
})