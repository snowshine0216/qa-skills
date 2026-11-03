import { expect, it } from 'vitest'
import { JSDOM } from 'jsdom'
import { readFileSync } from 'node:fs'
import { runInContext } from 'node:vm'
import { declaredAreas } from '../../../lib/dashboard/calendar/declared-metrics.mjs'

const asset = name => readFileSync(new URL(`../../../lib/dashboard/assets/${name}`, import.meta.url), 'utf8')
const settle = async () => { for (let index = 0; index < 5; index += 1) await new Promise(resolve => setTimeout(resolve, 0)) }
const data = (startDate = '2026-10-20', targetRecords = []) => ({ range: { startDate, endDate: startDate },
  areas: declaredAreas, targets: [], targetRecords })
const rttApplicable = { metricId: 'rtt-outcomes', effectiveDate: '2026-10-15', revision: 1, value: 0 }

function editor(handler) {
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
const reply = (status, body) => ({ ok: status < 400, status, json: async () => body })
const readRoutes = url => url.endsWith('/rtt-outcomes/2026-10-20') ? reply(200, rttApplicable)
  : url.endsWith('/rtt-outcomes/2026-10-15') ? reply(200, rttApplicable) : reply(404, { error: 'TARGET_NOT_FOUND' })

it('offers the declared catalog with a read-only unit and prefills the latest applicable value per metric and date', async () => {
  const ui = editor(async url => readRoutes(url))
  ui.render()
  await settle()
  expect([...ui.field('metricId').options].map(option => option.value)).toEqual(declaredAreas.map(area => area.metricId))
  expect(ui.field('metricId').tagName).toBe('SELECT')
  expect(ui.field('unit').tagName).toBe('OUTPUT')
  expect(ui.field('unit').value).toBe('qualifying issues in selected range')
  expect(ui.field('value').value).toBe('0')
  ui.choose('metricId', 'script-outcomes')
  await settle()
  expect(ui.field('value').value).toBe('')
  expect(ui.field('unit').value).toBe('job/build/TC outcomes')
  ui.choose('metricId', 'rtt-outcomes')
  ui.choose('effectiveDate', '2026-10-10')
  await settle()
  expect(ui.field('value').value).toBe('')
})

it('prefills the newly selected date instead of carrying the previous value when the picker fires input then change', async () => {
  const ui = editor(async url => url.endsWith('/rtt-outcomes/2026-10-17') ? reply(200, { ...rttApplicable, value: 5 }) : readRoutes(url))
  ui.render()
  await settle()
  ui.type('value', '9')
  ui.pick('effectiveDate', '2026-10-17')
  await settle()
  expect(ui.field('value').value).toBe('5')
  ui.pick('effectiveDate', '2026-10-10')
  await settle()
  expect(ui.field('value').value).toBe('')
  ui.pick('effectiveDate', '2026-10-20')
  await settle()
  expect(ui.field('value').value).toBe('9')
})

it('takes expectedRevision from the exact metric and effective date row only', async () => {
  const ui = editor(async (url, init) => init?.method === 'POST' ? reply(200, { revision: 2 }) : readRoutes(url))
  ui.render(data('2026-10-20', [rttApplicable]))
  await settle()
  ui.type('value', '0.4'); ui.type('reason', 'Later date')
  await ui.submit()
  expect(ui.posts[0]).toMatchObject({ effectiveDate: '2026-10-20', expectedRevision: 0, unit: 'qualifying issues in selected range' })
  ui.choose('effectiveDate', '2026-10-15')
  await settle()
  ui.type('reason', 'Same date')
  await ui.submit()
  expect(ui.posts[1]).toMatchObject({ effectiveDate: '2026-10-15', expectedRevision: 1 })
})

it('keeps the draft and the pending mutation across re-render and retries with the same mutation ID', async () => {
  let lost = true
  const ui = editor(async (url, init) => {
    if (init?.method !== 'POST') return readRoutes(url)
    if (lost) throw new Error('network lost')
    return reply(200, { revision: 1, value: 0.7 })
  })
  ui.render(data('2026-10-14'))
  await settle()
  ui.type('value', '0.7'); ui.type('reason', 'Owner target')
  await ui.submit()
  expect(ui.status()).toContain('Save failed')
  ui.render(data('2026-10-14'))
  await settle()
  expect(ui.field('value').value).toBe('0.7')
  expect(ui.field('reason').value).toBe('Owner target')
  lost = false
  await ui.submit()
  expect(ui.posts).toHaveLength(2)
  expect(ui.posts[1].mutationId).toBe(ui.posts[0].mutationId)
  expect(ui.posts[1].expectedRevision).toBe(ui.posts[0].expectedRevision)
  ui.type('value', '0.8'); ui.type('reason', 'Next edit')
  await ui.submit()
  expect(ui.posts[2].mutationId).not.toBe(ui.posts[0].mutationId)
})

it('reuses the original body when a lost response already committed and a re-render refreshes the revision', async () => {
  let committed = false
  const ui = editor(async (url, init) => {
    if (init?.method === 'POST') { committed = true; if (ui.posts.length === 1) throw new Error('response lost'); return reply(200, { revision: 1 }) }
    return committed ? reply(200, { ...rttApplicable, effectiveDate: '2026-10-14', revision: 1, value: 0.7 }) : reply(404, {})
  })
  ui.render(data('2026-10-14'))
  await settle()
  ui.type('value', '0.7'); ui.type('reason', 'Owner target')
  await ui.submit()
  ui.render(data('2026-10-14'))
  await settle()
  await ui.submit()
  expect(ui.posts.map(post => [post.mutationId === ui.posts[0].mutationId, post.expectedRevision])).toEqual([[true, 0], [true, 0]])
})

it('shows a stale-revision conflict with the current row and lets the owner reload it', async () => {
  const ui = editor(async (url, init) => init?.method === 'POST'
    ? reply(409, { error: 'STALE_REVISION', current: { revision: 3, value: 0.9 } }) : reply(404, {}))
  ui.render(data('2026-10-14'))
  await settle()
  ui.type('value', '0.2'); ui.type('reason', 'Stale tab')
  await ui.submit()
  expect(ui.status()).toContain('current revision 3 has value 0.9')
  ui.document.querySelector('[data-target-action="reload"]').click()
  expect(ui.field('value').value).toBe('0.9')
  await ui.submit()
  expect(ui.posts[1].expectedRevision).toBe(3)
  expect(ui.posts[1].mutationId).not.toBe(ui.posts[0].mutationId)
})

it('keeps the revision the draft was based on so a re-render cannot silently overwrite a newer target', async () => {
  let current = { ...rttApplicable, effectiveDate: '2026-10-20', revision: 1, value: 5 }
  const ui = editor(async (url, init) => init?.method === 'POST'
    ? reply(409, { error: 'STALE_REVISION', current }) : url.endsWith('/rtt-outcomes/2026-10-20') ? reply(200, current) : reply(404, {}))
  ui.render(data('2026-10-20', [current]))
  await settle()
  ui.type('value', '8'); ui.type('reason', 'Based on revision 1')
  current = { ...current, revision: 2, value: 7 }
  ui.render(data('2026-10-20', [current]))
  await settle()
  expect(ui.field('value').value).toBe('8')
  await ui.submit()
  expect(ui.posts[0].expectedRevision).toBe(1)
  expect(ui.status()).toContain('current revision 2 has value 7')
  ui.document.querySelector('[data-target-action="reapply"]').click()
  await ui.submit()
  expect(ui.posts[1]).toMatchObject({ value: 8, expectedRevision: 2 })
})

it('drops a saved notice once the owner edits that metric and date again', async () => {
  const ui = editor(async (url, init) => init?.method === 'POST' ? reply(200, { revision: 3 }) : readRoutes(url))
  ui.render(data('2026-10-14'))
  await settle()
  ui.type('value', '0.4'); ui.type('reason', 'Saved first')
  await ui.submit()
  expect(ui.status()).toBe('Saved revision 3.')
  ui.type('value', '9')
  ui.pick('effectiveDate', '2026-10-10')
  await settle()
  ui.pick('effectiveDate', '2026-10-14')
  await settle()
  expect(ui.field('value').value).toBe('9')
  expect(ui.status()).not.toContain('Saved')
})

it('still prefills when the reason is typed before the applicable value arrives', async () => {
  let release
  const gate = new Promise(resolve => { release = resolve })
  const ui = editor(async url => { await gate; return readRoutes(url) })
  ui.render()
  ui.type('reason', 'Typed early')
  release()
  await settle()
  expect(ui.field('value').value).toBe('0')
  expect(ui.field('reason').value).toBe('Typed early')
})

it('keeps a late result for one metric and date off another selected pair', async () => {
  let answer
  const ui = editor(async (url, init) => init?.method === 'POST'
    ? new Promise(resolve => { answer = () => resolve(reply(409, { error: 'STALE_REVISION', current: { revision: 4, value: 0.9 } })) })
    : readRoutes(url))
  ui.render(data('2026-10-14'))
  await settle()
  ui.type('value', '0.2'); ui.type('reason', 'Pair A')
  const pending = ui.submit()
  ui.pick('effectiveDate', '2026-10-10')
  await settle()
  await pending; answer(); await settle()
  expect(ui.status()).not.toContain('Conflict')
  expect(ui.document.querySelector('[data-target-action="reload"]')).toBeNull()
  ui.pick('effectiveDate', '2026-10-14')
  await settle()
  expect(ui.status()).toContain('current revision 4 has value 0.9')
})
