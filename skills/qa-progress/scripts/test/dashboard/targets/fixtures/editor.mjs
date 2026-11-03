// JSDOM harness that loads the real target editor browser assets.
import { JSDOM } from 'jsdom'
import { readFileSync } from 'node:fs'
import { runInContext } from 'node:vm'
import { declaredAreas } from '../../../../lib/dashboard/calendar/declared-metrics.mjs'

const asset = name => readFileSync(new URL(`../../../../lib/dashboard/assets/${name}`, import.meta.url), 'utf8')
export const settle = async () => { for (let index = 0; index < 5; index += 1) await new Promise(resolve => setTimeout(resolve, 0)) }
export const data = (startDate = '2026-10-20', targetRecords = []) => ({ range: { startDate, endDate: startDate },
  areas: declaredAreas, targets: [], targetRecords })
export const rttApplicable = { metricId: 'rtt-outcomes', effectiveDate: '2026-10-15', revision: 1, value: 0 }

export function editor(handler) {
  const dom = new JSDOM('<section id="targets-range"></section>', { runScripts: 'outside-only', url: 'http://127.0.0.1:8117' })
  const posts = []
  dom.window.fetch = async (url, init) => {
    if (init?.method === 'POST') posts.push(JSON.parse(init.body))
    return handler(String(url), init, posts)
  }
  const context = dom.getInternalVMContext()
  for (const name of ['calendar-json-display.js', 'targets/state.js', 'targets/api.js', 'targets/panel.js', 'targets.js']) {
    runInContext(asset(name), context)
  }
  const document = dom.window.document
  const render = (payload = data()) => dom.window.qaTargetsView.render(payload, document)
  const form = () => document.getElementById('target-form')
  const field = name => form().elements[name]
  const type = (name, value) => { field(name).value = value; field(name).dispatchEvent(new dom.window.Event('input', { bubbles: true })) }
  const choose = (name, value) => { field(name).value = value; field(name).dispatchEvent(new dom.window.Event('change', { bubbles: true })) }
  // Browsers fire input before change when a date picker or select changes.
  const pick = (name, value) => { field(name).value = value; for (const kind of ['input', 'change']) field(name).dispatchEvent(new dom.window.Event(kind, { bubbles: true })) }
  const submit = async () => { form().dispatchEvent(new dom.window.Event('submit', { cancelable: true, bubbles: true })); await settle() }
  return { dom, document, posts, render, field, type, choose, pick, submit, status: () => document.getElementById('target-status').textContent }
}
export const reply = (status, body) => ({ ok: status < 400, status, json: async () => body })
export const readRoutes = url => url.endsWith('/rtt-outcomes/2026-10-20') ? reply(200, rttApplicable)
  : url.endsWith('/rtt-outcomes/2026-10-15') ? reply(200, rttApplicable) : reply(404, { error: 'TARGET_NOT_FOUND' })
