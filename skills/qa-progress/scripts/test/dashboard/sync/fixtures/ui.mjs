import { JSDOM } from 'jsdom'
import { readFileSync, existsSync } from 'node:fs'
import { runInContext } from 'node:vm'

const assetUrl = name => new URL(`../../../../lib/dashboard/assets/${name}`, import.meta.url)
const asset = name => readFileSync(assetUrl(name), 'utf8')
export const tick = () => new Promise(resolve => setTimeout(resolve, 10))
export function ui(fetchOverride) {
  const dom = new JSDOM(asset('index.html'), { runScripts: 'outside-only', url: 'http://127.0.0.1:8117/' })
  const calls = []
  dom.window.fetch = async (path, options) => {
    const body = options?.body ? JSON.parse(options.body) : null
    calls.push({ path, body })
    if (body) return { ok: true, json: async () => ({ attemptId: 'persisted', revision: 1, state: 'queued',
      request: { ...body, requestedSources: [] }, sources: [] }) }
    return { ok: true, json: async () => path === '/api/sync-catalog' ? {
      sources: [{ id: ' .. 源 " < > ' }], adapter: 'Retained local evidence',
    } : { attempts: [] } }
  }
  if (fetchOverride) dom.window.fetch = fetchOverride
  for (const name of ['calendar-state.js', 'sync/summary.js', 'sync/api.js', 'sync/view.js', 'sync/controller.js']) {
    if (existsSync(assetUrl(name))) runInContext(asset(name), dom.getInternalVMContext())
  }
  return { dom, document: dom.window.document, calls }
}
