import { afterEach, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { runInContext } from 'node:vm'
import { JSDOM } from 'jsdom'
import { createRecordFixture, edit, launchFixture, selectKey, verificationItem,
  waitFor } from '../record-repair3-fixture.mjs'

const cleanup = []
afterEach(async () => { for (const dispose of cleanup.splice(0).reverse()) await dispose() })
const asset = name => readFileSync(new URL(`../../../lib/dashboard/assets/${name}`, import.meta.url), 'utf8')

async function boot(running, { fetchHook, onDom, onUntimedReady } = {}) {
  const page = `${running.url}/?start=2026-10-27&end=2026-10-27&syncStart=2026-10-01&syncEnd=2026-10-26`
  const dom = new JSDOM(await (await fetch(page)).text(), { runScripts: 'outside-only', url: page,
    pretendToBeVisual: true })
  const calls = []
  dom.window.fetch = (input, options) => {
    const url = String(input)
    calls.push({ input: url, method: options?.method ?? 'GET' })
    const fetchActual = () => fetch(new URL(url, running.url), options)
    return fetchHook ? fetchHook(url, options, fetchActual) : fetchActual()
  }
  cleanup.push(() => dom.window.close())
  onDom?.(dom)
  const context = dom.getInternalVMContext()
  for (const script of dom.window.document.querySelectorAll('script[src]')) {
    runInContext(asset(script.getAttribute('src').replace('/assets/', '')), context)
  }
  await waitFor(() => dom.window.document.querySelectorAll('#untimed button').length >= 5,
    'untimed navigation buttons')
  onUntimedReady?.()
  await waitFor(() => dom.window.document.getElementById('sync-history')?.dataset.signature === '',
    'initial empty Sync history render')
  return { dom, calls }
}

function responseLatch() {
  let release
  let arrive
  const released = new Promise(resolve => { release = resolve })
  const arrived = new Promise(resolve => { arrive = resolve })
  return {
    arrived,
    release,
    hold: async () => { arrive(); await released },
  }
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

for (const endpoint of ['/api/sync-catalog', '/api/sync-attempts']) {
  it(`does not finish startup while ${endpoint} is pending`, async () => {
    const cases = [['A-CR', 'jira:a\rb'], ['B-LF', 'jira:a\nb'], ['DOT', '..'],
      ['SPACES', ' jira: spaced '], ['PROTOTYPE', 'Object.prototype']]
    const items = cases.map(([key, id], index) => untimedItem(id, key, `readiness-${index}`))
    const fixture = await createRecordFixture(items, `calendar-readiness-${endpoint.split('/').at(-1)}`)
    cleanup.push(fixture.dispose)
    const running = await launchFixture(fixture)
    cleanup.push(running.dispose)
    const latch = responseLatch()
    let dom
    let signalUntimedReady
    let startupFinished = false
    const untimedReady = new Promise(resolve => { signalUntimedReady = resolve })
    const startup = boot(running, {
      onDom: value => { dom = value },
      onUntimedReady: signalUntimedReady,
      fetchHook: async (input, options, fetchActual) => {
        if (new URL(input, running.url).pathname === endpoint && (options?.method ?? 'GET') === 'GET') {
          await latch.hold()
        }
        return fetchActual()
      },
    })
    let startupError
    const startupOutcome = startup.then(value => {
      startupFinished = true
      return value
    }, error => {
      startupFinished = true
      startupError = error
    })

    try {
      await Promise.race([
        Promise.all([untimedReady, latch.arrived]),
        startupOutcome.then(() => {
          throw startupError ?? new Error(`Startup finished while ${endpoint} was pending`)
        }),
      ])
      expect(startupFinished).toBe(false)
    } finally {
      latch.release()
      await waitFor(() => dom.window.document.getElementById('sync-history')?.dataset.signature === '',
        'initial empty Sync history render before DOM close')
    }

    await startupOutcome
    if (startupError) throw startupError
    expect(startupFinished).toBe(true)
  })
}
