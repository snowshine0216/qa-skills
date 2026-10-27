import { it, expect } from 'vitest'
import { mkdtempSync, realpathSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { runInContext } from 'node:vm'
import { JSDOM } from 'jsdom'
import { rebuildIndex } from '../../lib/dashboard/index.mjs'
import { sha256 } from '../../lib/dashboard/source.mjs'
import { startServer } from '../../lib/dashboard/server.mjs'
const fixture = name => JSON.parse(readFileSync(new URL(`../review/fixtures/${name}.json`, import.meta.url)))
it('real JSON API and DOM expose actual classification counts and qualified positive label evidence', async () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'consumer-clarity-')))
  const seed = fixture('automation-seed'), labels = fixture('label-observations')
  const values = [seed, [labels[0]], [labels[1]]]
  const sources = values.map((items, index) => {
    const bytes = JSON.stringify({ schema: 'qa-progress-review-items/v1', observedAt: null, observedDate: '2026-10-26', sourceRef: 'retained', items })
    writeFileSync(join(root, `${index}.json`), bytes)
    return { id: `source-${index}`, type: 'item-snapshot', path: `${index}.json`, sha256: sha256(bytes) }
  })
  const dbPath = join(root, 'review.sqlite')
  const indexed = await rebuildIndex({ root, dbPath, manifest: { schema: 'qa-progress-dashboard-intake/v1', sources } })
  expect(indexed.rejected).toEqual([])
  const { server, url } = await startServer({ root, dbPath, port: 0 })
  const dom = new JSDOM('<main></main>', { runScripts: 'outside-only' })
  try {
    const data = await (await fetch(`${url}/api/items`)).json()
    expect(data.automationSummary).toEqual({ repairs: 11, newAutomation: 1, unknown: 0, total: 12 })
    const item = data.items.find(row => row.key === 'BCIN-10455')
    expect(item.observedAt).toBeNull()
    expect(item.revisionStatus).toBe('ambiguous')
    expect(item.labelObservations[0]).toMatchObject({ label: 'ai-discovered', observedAt: '2026-10-26T04:33:17.000Z' })
    runInContext(await (await fetch(`${url}/assets/render.js`)).text(), dom.getInternalVMContext())
    const renderer = dom.window.qaReviewRenderer
    dom.window.document.querySelector('main').innerHTML = renderer.automationSummaryHtml(data.automationSummary) + data.items.map(row => renderer.itemHtml(row)).join('')
    expect(dom.window.document.querySelector('main').textContent).toContain('11 Automation repairs')
    expect(dom.window.document.querySelector('main').textContent).toContain('1 New automation')
    const summary = [...dom.window.document.querySelectorAll('summary')].find(row => row.textContent.includes('BCIN-10455'))
    expect(summary.textContent).toContain('Recorded ai-discovered observation')
    expect(summary.textContent).toContain('Older snapshot ordering unresolved')
    const detail = summary.parentElement.querySelector('.label-observations')
    expect(detail.textContent).toContain('2026-10-26T04:33:17.000Z')
    expect(detail.textContent).toContain('Owner attested; run/candidate join unresolved')
    expect(detail.textContent).toContain('Human verdict: unknown')
    expect((await fetch(`${url}/api/items`, { method: 'POST' })).status).toBe(405)
    for (const source of sources) expect(sha256(readFileSync(join(root, source.path)))).toBe(source.sha256)
  } finally { dom.window.close(); await new Promise(resolve => server.close(resolve)); rmSync(root, { recursive: true, force: true }) }
})
