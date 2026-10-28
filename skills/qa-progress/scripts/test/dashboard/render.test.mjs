import { it, expect } from 'vitest'
import { JSDOM } from 'jsdom'
import { readFileSync } from 'node:fs'
import { runInContext } from 'node:vm'
const asset = name => readFileSync(new URL(`../../lib/dashboard/assets/${name}`, import.meta.url), 'utf8')
it('loads separate classic scripts without global name collisions and escapes unsafe item content', async () => {
  const dom = new JSDOM(asset('index.html'), { runScripts: 'outside-only', url: 'http://127.0.0.1:8117' })
  dom.window.fetch = async () => ({ ok: true, json: async () => ({ items: [], sources: [], rejected: [], qualification: 'unknown' }) })
  try {
    const context = dom.getInternalVMContext()
    runInContext(asset('render.js'), context)
    runInContext(asset('overview.js'), context)
    expect(() => runInContext(asset('dashboard.js'), context)).not.toThrow()
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(dom.window.document.title).toBe('AI Validation Metrics · Daily')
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
