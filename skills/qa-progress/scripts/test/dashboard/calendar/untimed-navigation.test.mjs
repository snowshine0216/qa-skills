import { afterEach, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { runInContext } from 'node:vm'
import { JSDOM } from 'jsdom'
import { createRecordFixture, edit, launchFixture, selectKey, verificationItem,
  waitFor } from '../record-repair3-fixture.mjs'

const cleanup = []
afterEach(async () => { for (const dispose of cleanup.splice(0).reverse()) await dispose() })
const asset = name => readFileSync(new URL(`../../../lib/dashboard/assets/${name}`, import.meta.url), 'utf8')

async function boot(running) {
  const page = `${running.url}/?start=2026-10-27&end=2026-10-27&syncStart=2026-10-01&syncEnd=2026-10-26`
  const dom = new JSDOM(await (await fetch(page)).text(), { runScripts: 'outside-only', url: page,
    pretendToBeVisual: true })
  const calls = []
  dom.window.fetch = (input, options) => {
    calls.push({ input: String(input), method: options?.method ?? 'GET' })
    return fetch(new URL(String(input), running.url), options)
  }
  const context = dom.getInternalVMContext()
  for (const script of dom.window.document.querySelectorAll('script[src]')) {
    runInContext(asset(script.getAttribute('src').replace('/assets/', '')), context)
  }
  await waitFor(() => dom.window.document.querySelectorAll('#untimed button').length >= 5,
    'untimed navigation buttons')
  return { dom, calls }
}

const untimedItem = (id, key, issueId) => ({ ...verificationItem(id, key, issueId), eventTime: null })
const untimedButton = (dom, key) => [...dom.window.document.querySelectorAll('#untimed button')]
  .find(button => button.textContent.includes(key))

it('selects exact lossless untimed identities and restores the originating draft without side effects', async () => {
  const cases = [['A-CR', 'jira:a\rb'], ['B-LF', 'jira:a\nb'], ['DOT', '..'],
    ['SPACES', ' jira: spaced '], ['PROTOTYPE', 'Object.prototype']]
  const fixture = await createRecordFixture(cases.map(([key, id], index) =>
    untimedItem(id, key, `untimed-${index}`)), 'calendar-untimed-navigation')
  cleanup.push(fixture.dispose)
  const running = await launchFixture(fixture)
  cleanup.push(running.dispose)
  const { dom, calls } = await boot(running)
  cleanup.push(() => dom.window.close())

  selectKey(dom, 'A-CR')
  edit(dom, 'ai-verify-pass', 'Unsaved CR draft remains attached to A.')
  const initialUrl = dom.window.location.href
  expect(untimedButton(dom, 'A-CR').dataset.recordId).toContain('%0D')
  expect(untimedButton(dom, 'B-LF').dataset.recordId).toContain('%0A')
  untimedButton(dom, 'B-LF').click()
  expect(dom.window.document.querySelector('#record-detail h3').textContent).toBe('B-LF')
  expect(dom.window.document.activeElement.id).toBe('record-detail')
  expect(dom.window.location.href).toBe(initialUrl)

  for (const key of ['DOT', 'SPACES', 'PROTOTYPE']) {
    untimedButton(dom, key).click()
    expect(dom.window.document.querySelector('#record-detail h3').textContent).toBe(key)
  }
  untimedButton(dom, 'A-CR').click()
  expect(dom.window.document.getElementById('correction-reason').value)
    .toBe('Unsaved CR draft remains attached to A.')
  expect(calls.some(call => call.method === 'POST')).toBe(false)
})
