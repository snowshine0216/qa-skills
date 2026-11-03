import { expect, it } from 'vitest'
import { data, editor, readRoutes, reply, rttApplicable, settle } from './fixtures/editor.mjs'
import { declaredAreas } from '../../../lib/dashboard/calendar/declared-metrics.mjs'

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
