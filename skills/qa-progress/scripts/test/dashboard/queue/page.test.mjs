import { afterEach, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { runInContext } from 'node:vm'
import { JSDOM } from 'jsdom'
import { startServer } from '../../../lib/dashboard/server.mjs'
import { scenario } from '../pr-measures/fixtures/cross-kind-admission.mjs'
import { createRecordFixture, launchFixture, verificationItem, waitFor } from '../record-repair3-fixture.mjs'

// M4 page: resolving a queue row goes through the backend, then the calendar reloads and the counts follow.
const cleanup = []
afterEach(async () => { for (const dispose of cleanup.splice(0).reverse()) await dispose() })
const asset = name => readFileSync(new URL(`../../../lib/dashboard/assets/${name}`, import.meta.url), 'utf8')

async function boot(running, query) {
  const page = `${running.url}/?${query}`
  const dom = new JSDOM(await (await fetch(page)).text(), { runScripts: 'outside-only', url: page, pretendToBeVisual: true })
  const calls = []
  dom.window.fetch = (input, options) => {
    calls.push({ url: String(input), method: options?.method ?? 'GET', body: options?.body ?? null })
    return fetch(new URL(String(input), running.url), options)
  }
  cleanup.push(() => dom.window.close())
  const context = dom.getInternalVMContext()
  for (const script of dom.window.document.querySelectorAll('script[src]')) runInContext(asset(script.getAttribute('src').replace('/assets/', '')), context)
  await waitFor(() => dom.window.document.querySelector('#confirmation-queue h2'), 'queue heading')
  return { dom, doc: dom.window.document, calls }
}
const heading = doc => doc.querySelector('#confirmation-queue h2').textContent
const group = (doc, kind) => doc.querySelector(`#queue-list .queue-group[data-kind="${kind}"]`)
const submit = (dom, form) => form.dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }))

it('confirms a merged PR from the queue; the PR leaves the queue and its evidence row is counted', async () => {
  await scenario(async ({ root, dbPath, sync }) => {
    await sync('first')
    const running = await startServer({ root, appDbPath: dbPath, port: 0, sync: { rtt: null } })
    cleanup.push(() => new Promise(resolve => running.server.close(resolve)))
    const { dom, doc, calls } = await boot(running, 'start=2026-10-30&end=2026-10-30&syncStart=2026-10-30&syncEnd=2026-10-30')
    await waitFor(() => group(doc, 'pr-confirmation'), 'PR group')
    const before = Number(heading(doc).match(/\((\d+)\)/)[1])
    const form = group(doc, 'pr-confirmation').querySelector('form.queue-confirm')
    form.elements.kind.value = 'ai-fix'
    form.elements.tcsFixedCount.value = '1'
    form.elements.tcsNotFixedCount.value = '0'
    submit(dom, form)
    await waitFor(() => !group(doc, 'pr-confirmation'), 'PR group resolved')
    expect(heading(doc)).toBe(`Needs your confirmation (${before - 1})`)
    const post = calls.find(call => call.method === 'POST')
    expect(post.url).toBe('/api/pr-confirmations')
    expect(JSON.parse(post.body)).toMatchObject({ number: 5, expectedRevision: 0, value: { kind: 'ai-fix', tcsFixedCount: 1, tcsNotFixedCount: 0 } })
    expect(JSON.parse(post.body).mutationId).toEqual(expect.any(String))
    const row = [...doc.querySelectorAll('#daily-groups .evidence-row')].find(item => item.textContent.includes('#5'))
    expect(row.dataset.counted).toBe('true')
    expect(doc.getElementById('queue-status').textContent).toContain('Saved')
  })
})

it('shows a refused save in words and keeps the row', async () => {
  await scenario(async ({ root, dbPath, sync }) => {
    await sync('first')
    const running = await startServer({ root, appDbPath: dbPath, port: 0, sync: { rtt: null } })
    cleanup.push(() => new Promise(resolve => running.server.close(resolve)))
    const { dom, doc } = await boot(running, 'start=2026-10-30&end=2026-10-30&syncStart=2026-10-30&syncEnd=2026-10-30')
    await waitFor(() => group(doc, 'pr-confirmation'), 'PR group')
    const form = group(doc, 'pr-confirmation').querySelector('form.queue-confirm')
    form.dataset.factsDigest = 'b'.repeat(64)
    form.elements.kind.value = 'other'
    form.elements.tcsFixedCount.value = '0'
    form.elements.tcsNotFixedCount.value = '0'
    submit(dom, form)
    await waitFor(() => form.querySelector('.queue-form-status').textContent.startsWith('The PR'), 'refusal')
    expect(form.querySelector('.queue-form-status').textContent).toContain('changed since this list was read')
    expect(group(doc, 'pr-confirmation')).not.toBeNull()
  })
})

it('sets an RTT target from the queue; the RTT card shows it and the target row leaves', async () => {
  const fixture = await createRecordFixture([verificationItem('rtt:K-1', 'K-1')], 'queue-target')
  cleanup.push(fixture.dispose)
  const running = await launchFixture(fixture)
  cleanup.push(running.dispose)
  const { dom, doc } = await boot(running, 'start=2026-10-27&end=2026-10-27&syncStart=2026-10-01&syncEnd=2026-10-26')
  await waitFor(() => group(doc, 'unset-target'), 'target group')
  expect(doc.querySelector('[data-area-card="rtt"] .kpi-target').textContent).toBe('Target unset')
  const form = group(doc, 'unset-target').querySelector('form.queue-target')
  form.elements.value.value = '2'
  form.elements.reason.value = 'Owner goal for the pilot'
  submit(dom, form)
  await waitFor(() => !group(doc, 'unset-target'), 'target group resolved')
  expect(doc.querySelector('[data-area-card="rtt"] .kpi-target').textContent).toBe('Target 2')
})

it('opens the record in the review panel from a Correct row', async () => {
  const fixture = await createRecordFixture([verificationItem('rtt:K-2', 'K-2')], 'queue-correct')
  cleanup.push(fixture.dispose)
  const running = await launchFixture(fixture)
  cleanup.push(running.dispose)
  const { doc } = await boot(running, 'start=2026-10-27&end=2026-10-27&syncStart=2026-10-01&syncEnd=2026-10-26')
  await waitFor(() => doc.querySelector('#record-list [data-record-id]'), 'record list')
  doc.getElementById('queue-list').insertAdjacentHTML('beforeend', `<button type="button" data-queue-action="correct" data-record-id="${encodeURIComponent('rtt:K-2')}">Correct</button>`)
  doc.querySelector('#queue-list [data-queue-action="correct"]').click()
  expect(doc.querySelector('#record-detail h3').textContent).toBe('K-2')
})
