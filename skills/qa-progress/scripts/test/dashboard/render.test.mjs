import { it, expect } from 'vitest'
import { JSDOM } from 'jsdom'
import { readFileSync } from 'node:fs'
import { runInContext } from 'node:vm'
const asset = name => readFileSync(new URL(`../../lib/dashboard/assets/${name}`, import.meta.url), 'utf8')
it('loads separate classic scripts without global name collisions and escapes unsafe item content', async () => {
  const dom = new JSDOM(asset('index.html'), { runScripts: 'outside-only', url: 'http://127.0.0.1:8117' })
  dom.window.fetch = async input => String(input).startsWith('/api/calendar')
    ? { ok: true, json: async () => ({ mode: 'single-day', areas: [],
      span: { rtt: { retainedCount: 0, status: 'qualified' } },
      days: [{ date: '2026-10-28', rtt: { status: 'unknown', retainedCount: 0,
        numerator: 0, denominator: 0, rate: null, components: { passed: 0, failed: 0, blocked: 0 },
        recordIds: [], exclusions: [], coverage: { status: 'unknown' } } }],
      untimed: [], sources: [] }) }
    : { ok: true, json: async () => ({ records: [] }) }
  try {
    const context = dom.getInternalVMContext()
    runInContext(asset('render.js'), context)
    runInContext(asset('calendar-state.js'), context)
    runInContext(asset('calendar-json-display.js'), context)
    runInContext(asset('calendar-sources.js'), context)
    runInContext(asset('calendar-view.js'), context)
    expect(() => runInContext(asset('dashboard.js'), context)).not.toThrow()
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(dom.window.document.title).toContain('AI Validation Metrics ·')
    expect(dom.window.document.querySelector('footer').textContent).toContain('Reasoned corrections commit to the local backend')
    const html = dom.window.qaReviewRenderer.itemHtml({ key: '<img src=x onerror=alert(1)>', title: 'unsafe', metadata: {}, sourceRef: 'javascript:alert(1)' })
    const content = new JSDOM(html)
    expect(content.window.document.querySelector('img')).toBeNull()
    const lineage = dom.window.qaReviewRenderer.itemHtml({ key: 'SYN/original', metadata: { lineage: { executionId: 'SYN/original', relation: 'reclassification', summaryConflict: true, views: [{ key: 'view', summary: { tc: { total: 5, pass: 1 } } }], retestDossiers: ['audit/I-02.md'] } } })
    expect(lineage).toContain('Execution lineage')
    expect(lineage).toContain('unresolved conflict')
    expect(lineage).toContain('Retest dossiers')
    expect(content.window.document.querySelector('a[href^="javascript:"]')).toBeNull()
    content.window.close()
  } finally { dom.window.close() }
})
