import { afterEach, expect, it } from 'vitest'
import { clientFixture } from './fixtures/client.mjs'
import { settled } from './fixtures/local.mjs'
const cleanup = []
afterEach(async () => { for (const close of cleanup.splice(0).reverse()) await close() })
async function setup() { const ui = await clientFixture(); cleanup.push(ui.close); await ui.start(); ui.dates(); return ui }
const posts = ui => ui.calls.filter(call => call.body)

it('acknowledged same-payload primary clicks allocate distinct deliberate operations', async () => {
  const ui = await setup(); await ui.click(); await settled(ui.url); await ui.click()
  expect(posts(ui)[0].body.mutationId).not.toBe(posts(ui)[1].body.mutationId)
  expect(await settled(ui.url)).toHaveLength(2)
  expect(ui.reads).toHaveLength(4)
})

it.each(['queued', 'current'])('positive matching GET %s acknowledges unknown A, so next A is new', async snapshot => {
  const ui = await setup(); ui.choose([' A 源 ']); ui.fault.lose = 1; await ui.click()
  const first = posts(ui)[0]
  if (snapshot === 'queued') {
    expect(first.receipt.state).toBe('queued')
    ui.fault.list = async response => ({ ok: true, json: async () => ({
      ...(await response.json()), attempts: [first.receipt],
    }) })
  }
  ui.choose(['B']); await ui.click()
  ui.choose([' A 源 ']); await ui.click()
  expect(posts(ui).at(-1).body.mutationId).not.toBe(first.body.mutationId)
  expect((await settled(ui.url)).filter(attempt => attempt.request.syncStart === '2026-10-01')).toHaveLength(3)
})

it.each(['empty', 'error'])('GET %s leaves unknown source-set command recoverable after equivalent source reordering', async outcome => {
  const ui = await setup(); ui.fault.lose = 1; await ui.click()
  const first = posts(ui)[0].body
  ui.fault.list = outcome === 'error' ? async () => { throw new Error('INJECTED_LIST_ERROR') } :
    async () => ({ ok: true, json: async () => ({ attempts: [] }) })
  ui.choose(['B']); await ui.click()
  const choices = ui.document.getElementById('sync-source-choices')
  choices.append(choices.querySelector('label'))
  ui.choose(['B', ' A 源 ']); await ui.click()
  expect(posts(ui).at(-1).body).toEqual(first)
  expect(await settled(ui.url)).toHaveLength(2)
  expect(ui.reads).toHaveLength(3)
})
