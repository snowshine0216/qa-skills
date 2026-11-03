import { expect, it } from 'vitest'
import { data, editor, readRoutes, reply, rttApplicable, settle } from './fixtures/editor.mjs'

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
