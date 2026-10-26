import { it, expect } from 'vitest'
import { mkdtempSync, realpathSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { JSDOM } from 'jsdom'
import { runInContext } from 'node:vm'
import { rebuildIndex } from '../../lib/dashboard/index.mjs'
import { queryIndex } from '../../lib/dashboard/query.mjs'
import { startServer } from '../../lib/dashboard/server.mjs'
import { sha256 } from '../../lib/dashboard/source.mjs'
import { richSnapshot, changed, malformedCases, nullablePaths, evidenceBytes, packageBytes } from './fixtures/intake-contract.mjs'
function fixture() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'intake-matrix-')))
  writeFileSync(join(root, 'evidence.json'), evidenceBytes); writeFileSync(join(root, 'package.zip'), packageBytes)
  const valid = changed(richSnapshot(), 'inputs.0.sha256', sha256(evidenceBytes))
  const source = (id, data, extra = {}) => {
    const bytes = JSON.stringify(data); writeFileSync(join(root, `${id}.json`), bytes)
    return { id, type: 'item-snapshot', path: `${id}.json`, sha256: sha256(bytes), ...extra }
  }
  return { root, valid, source, dbPath: join(root, 'review.sqlite') }
}
it('quarantines every consumed malformed container/record/scalar while query, renderer and HTTP retain valid data', async () => {
  const f = fixture(), bad = malformedCases.map(row => f.source(row.id, changed(f.valid, row.path, row.value)))
  const downloads = [null, [], 'bad', 5, false].map((value, index) => f.source(`download-member-${index}`, f.valid, { downloads: [value] }))
  const options = { ...f, manifest: { schema: 'qa-progress-dashboard-intake/v1', sources: [f.source('good', f.valid), ...bad, ...downloads,
    f.source('download-object', f.valid, { downloads: {} })] } }
  let server
  const dom = new JSDOM('<main></main>', { runScripts: 'outside-only' })
  try {
    const result = await rebuildIndex(options)
    expect(result.rejected.map(row => row.id).sort()).toEqual(options.manifest.sources.filter(row => row.id !== 'good').map(row => row.id).sort())
    expect(result.rejected.every(row => row.code === 'INVALID_PROJECTION_SHAPE')).toBe(true)
    const query = queryIndex(options)
    expect(query.items.map(row => row.key)).toEqual(['SYN-1'])
    runInContext(readFileSync(new URL('../../lib/dashboard/assets/render.js', import.meta.url), 'utf8'), dom.getInternalVMContext())
    const renderer = dom.window.qaReviewRenderer
    expect(() => { dom.window.document.querySelector('main').innerHTML = query.sources.map(renderer.sourceHtml).join('') +
      query.items.map(row => renderer.itemHtml(row)).join('') + renderer.streamMetrics('feature-testing', query.sources) }).not.toThrow()
    const started = await startServer({ ...options, port: 0 }); server = started.server
    const response = await fetch(`${started.url}/api/items`); expect(response.status).toBe(200)
    expect((await response.json()).items).toHaveLength(1)
    expect((await rebuildIndex(options)).digest).toBe(result.digest)
    for (const source of options.manifest.sources) expect(sha256(readFileSync(join(f.root, source.path)))).toBe(source.sha256)
  } finally { dom.window.close(); if (server) await new Promise(resolve => server.close(resolve)); rmSync(f.root, { recursive: true, force: true }) }
})
it('preserves supported nulls, legacy string gaps, opaque metadata, coverage object/array and safe derived-field recomputation', async () => {
  const f = fixture()
  try {
    const variants = [f.valid, ...nullablePaths.map(path => changed(f.valid, path, null)), changed(f.valid, 'coverage', []),
      changed(changed(f.valid, 'items.0.labelObservations', { untrusted: [null] }), 'items.0.automationIdentity', [null])]
    const sources = variants.map((data, index) => f.source(`valid-${index}`, data))
    const result = await rebuildIndex({ ...f, manifest: { schema: 'qa-progress-dashboard-intake/v1', sources } })
    expect(result.rejected).toEqual([])
    const query = queryIndex(f)
    expect(query.items.every(item => Array.isArray(item.labelObservations))).toBe(true)
    expect(query.items.some(item => item.revisions.some(revision => revision.metadata?.opaque?.toString === 7))).toBe(true)
    expect(query.items.some(item => item.automationIdentity !== undefined)).toBe(false)
  } finally { rmSync(f.root, { recursive: true, force: true }) }
})
