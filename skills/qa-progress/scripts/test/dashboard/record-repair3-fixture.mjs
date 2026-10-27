import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runInContext } from 'node:vm'
import { JSDOM } from 'jsdom'
import { admitApplicationRecords } from '../../lib/dashboard/record-store.mjs'
import { startServer } from '../../lib/dashboard/server.mjs'
import { sha256 } from '../../lib/dashboard/source.mjs'

const asset = name => readFileSync(new URL(`../../lib/dashboard/assets/${name}`, import.meta.url), 'utf8')

export function verificationItem(id, key, issueId = key) {
  return { id, key, stream: 'rtt', kind: 'verification', outcome: 'ai-verify-failed',
    observedAt: '2026-10-27T03:00:00Z', eventTime: '2026-10-27T01:00:00Z',
    sourceRef: `synthetic/${key}.json`, metadata: { issueId } }
}

export async function createRecordFixture(items, name = 'repair3') {
  const root = realpathSync(mkdtempSync(join(tmpdir(), `avm-${name}-`)))
  const dbPath = join(root, 'metrics.sqlite')
  const snapshot = { schema: 'qa-progress-review-items/v1', sourceRef: 'synthetic/source.json',
    observedAt: '2026-10-27T03:00:00Z', items }
  const bytes = JSON.stringify(snapshot)
  writeFileSync(join(root, 'source.json'), bytes)
  await admitApplicationRecords({ root, dbPath, sources: [
    { id: `synthetic-${name}`, type: 'item-snapshot', path: 'source.json', sha256: sha256(bytes) },
  ] })
  return { root, dbPath, dispose: () => rmSync(root, { recursive: true, force: true }) }
}

export async function launchFixture(fixture, options = {}) {
  const running = await startServer({ root: fixture.root, appDbPath: fixture.dbPath, port: 0, ...options })
  return { ...running, dispose: () => new Promise(resolve => running.server.close(resolve)) }
}

export async function bootRecordUi(running) {
  const html = await (await fetch(running.url)).text()
  const dom = new JSDOM(html, { runScripts: 'outside-only', url: running.url })
  dom.window.fetch = (input, options) => fetch(new URL(String(input), running.url), options)
  const context = dom.getInternalVMContext()
  runInContext(asset('render.js'), context)
  runInContext(asset('record-view.js'), context)
  runInContext(asset('record-ui.js'), context)
  await waitFor(() => dom.window.document.querySelectorAll('.record-choice').length > 0)
  return dom
}

export async function waitFor(predicate, message = 'condition') {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (predicate()) return
    await new Promise(resolve => setTimeout(resolve, 10))
  }
  throw new Error(`Timed out waiting for ${message}`)
}

export function selectKey(dom, key) {
  const buttons = [...dom.window.document.querySelectorAll('.record-choice')]
  const button = buttons.find(candidate => candidate.querySelector('span')?.textContent === key)
  if (!button) throw new Error(`Missing record button ${key}`)
  button.click()
}

export function edit(dom, value, reason) {
  const document = dom.window.document
  document.getElementById('correction-value').value = value
  document.getElementById('correction-reason').value = reason
  document.getElementById('correction-form').dispatchEvent(new dom.window.Event('input', { bubbles: true }))
}

export function submit(dom) {
  dom.window.document.getElementById('correction-form').dispatchEvent(new dom.window.Event('submit', {
    bubbles: true, cancelable: true,
  }))
}
