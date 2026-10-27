import { expect, it } from 'vitest'
import { JSDOM } from 'jsdom'
import { readFileSync } from 'node:fs'
import { runInContext } from 'node:vm'

const asset = name => readFileSync(new URL(`../../lib/dashboard/assets/${name}`, import.meta.url), 'utf8')
const settle = () => new Promise(resolve => setTimeout(resolve, 0))
function record(id, outcome, revision = 1) {
  return { id, key: id, stream: 'rtt', kind: 'verification', revision, rawValue: outcome,
    effectiveValue: outcome, eventTime: '2026-10-27T01:00:00Z', selection: { state: 'single', candidates: [] },
    eligibility: { state: 'included', reason: 'Eligible.' }, identity: { state: 'resolved', recordId: id },
    conflict: { active: false }, evidence: { sourceId: id, sourcePath: `${id}.json`, sourceSha256: 'a'.repeat(64) },
    summary: { passed: 0, failed: 0, blocked: 0, timed: 1, untimed: 0, excluded: 0 }, history: [] }
}
function boot(dom, fetch) {
  dom.window.fetch = fetch
  const context = dom.getInternalVMContext()
  runInContext(asset('render.js'), context); runInContext(asset('record-view.js'), context)
  runInContext(asset('record-ui.js'), context)
}
function edit(dom, value, reason) {
  const select = dom.window.document.getElementById('correction-value')
  select.value = value; select.dispatchEvent(new dom.window.Event('change', { bubbles: true }))
  const input = dom.window.document.getElementById('correction-reason')
  input.value = reason; input.dispatchEvent(new dom.window.Event('input', { bubbles: true }))
}

for (const outcome of ['success', 'failure', 'stale']) {
  it(`preserves live B edits when A completes with ${outcome}`, async () => {
    const dom = new JSDOM(asset('index.html'), { runScripts: 'outside-only', url: 'http://127.0.0.1:8117' })
    let resolvePost
    boot(dom, async (_url, options) => !options ? { ok: true, json: async () => ({ records: [
      record('A', 'ai-verify-failed'), record('B', 'ai-verify-blocked'),
    ] }) } : new Promise(resolve => { resolvePost = resolve }))
    try {
      await settle(); edit(dom, 'ai-verify-pass', 'A request reason')
      dom.window.document.getElementById('correction-form').dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }))
      dom.window.document.querySelector('[data-record-id="B"]').click()
      edit(dom, 'ai-verify-failed', 'B live reason')
      const savedA = { ...record('A', 'ai-verify-pass', 2), history: [{ action: 'correct', mutationId: 'A-save' }] }
      const response = outcome === 'success' ? { ok: true, status: 200, json: async () => savedA } :
        outcome === 'stale' ? { ok: false, status: 409, json: async () => ({ error: 'STALE_REVISION', current: savedA }) } :
          { ok: false, status: 503, json: async () => ({ error: 'SAVE_UNAVAILABLE' }) }
      resolvePost(response); await settle()
      expect(dom.window.document.getElementById('record-detail').textContent).toContain('B')
      expect(dom.window.document.getElementById('correction-value').value).toBe('ai-verify-failed')
      expect(dom.window.document.getElementById('correction-reason').value).toBe('B live reason')
      dom.window.document.querySelector('[data-record-id="A"]').click()
      expect(dom.window.document.getElementById('record-status').textContent)
        .toContain(outcome === 'success' ? 'Saved' : 'Save failed')
      dom.window.document.querySelector('[data-record-id="B"]').click()
      expect(dom.window.document.getElementById('correction-reason').value).toBe('B live reason')
    } finally { dom.window.close() }
  })
}

it('preserves newer edits typed into A while its earlier request is in flight', async () => {
  const dom = new JSDOM(asset('index.html'), { runScripts: 'outside-only', url: 'http://127.0.0.1:8117' })
  let resolvePost
  boot(dom, async (_url, options) => !options ? { ok: true,
    json: async () => ({ records: [record('A', 'ai-verify-failed')] }) } :
    new Promise(resolve => { resolvePost = resolve }))
  try {
    await settle(); edit(dom, 'ai-verify-pass', 'First A request')
    dom.window.document.getElementById('correction-form').dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }))
    edit(dom, 'ai-verify-blocked', 'Newer unsaved A edit')
    resolvePost({ ok: true, status: 200, json: async () => ({ ...record('A', 'ai-verify-pass', 2),
      history: [{ action: 'correct', mutationId: 'first' }] }) })
    await settle()
    expect(dom.window.document.getElementById('correction-value').value).toBe('ai-verify-blocked')
    expect(dom.window.document.getElementById('correction-reason').value).toBe('Newer unsaved A edit')
    expect(dom.window.document.getElementById('record-status').textContent).toContain('Newer draft retained')
  } finally { dom.window.close() }
})

function correctedRecord() {
  return { ...record('A', 'ai-verify-blocked', 2), effectiveValue: 'ai-verify-pass',
    history: [{ action: 'correct', value: 'ai-verify-pass', reason: 'Earlier override.' }] }
}
function clearedRecord() {
  return { ...record('A', 'ai-verify-blocked', 3), history: [
    { action: 'correct', value: 'ai-verify-pass', reason: 'Earlier override.' },
    { action: 'clear', value: null, reason: 'Use source.' },
  ] }
}

it('resets a no-edit successful clear to the acknowledged raw value and empty reason', async () => {
  const dom = new JSDOM(asset('index.html'), { runScripts: 'outside-only', url: 'http://127.0.0.1:8117' })
  let request
  boot(dom, async (_url, options) => !options ? { ok: true,
    json: async () => ({ records: [correctedRecord()] }) } :
    (request = JSON.parse(options.body), { ok: true, status: 200, json: async () => clearedRecord() }))
  try {
    await settle(); edit(dom, 'ai-verify-pass', 'Use source.')
    dom.window.document.getElementById('clear-correction').click(); await settle()
    expect(request).toMatchObject({ action: 'clear', value: null, reason: 'Use source.' })
    expect(dom.window.document.getElementById('record-status').textContent).toBe('Cleared at durable revision 3.')
    expect(dom.window.document.getElementById('correction-value').value).toBe('ai-verify-blocked')
    expect(dom.window.document.getElementById('correction-reason').value).toBe('')
  } finally { dom.window.close() }
})

it('preserves a genuinely newer draft edited while clear is in flight', async () => {
  const dom = new JSDOM(asset('index.html'), { runScripts: 'outside-only', url: 'http://127.0.0.1:8117' })
  let resolvePost
  boot(dom, async (_url, options) => !options ? { ok: true,
    json: async () => ({ records: [correctedRecord()] }) } : new Promise(resolve => { resolvePost = resolve }))
  try {
    await settle(); edit(dom, 'ai-verify-pass', 'Use source.')
    dom.window.document.getElementById('clear-correction').click()
    edit(dom, 'ai-verify-failed', 'Newer edit during clear')
    resolvePost({ ok: true, status: 200, json: async () => clearedRecord() }); await settle()
    expect(dom.window.document.getElementById('record-status').textContent).toContain('Newer draft retained')
    expect(dom.window.document.getElementById('correction-value').value).toBe('ai-verify-failed')
    expect(dom.window.document.getElementById('correction-reason').value).toBe('Newer edit during clear')
  } finally { dom.window.close() }
})
