import { createSyncExecutor } from '../../lib/dashboard/sync/executor.mjs'
import { listRetainedRecords } from '../../lib/dashboard/record-store.mjs'
import { nativeFixture, writeRun, request, settle as settleSync } from './feature-execution/fixtures/native.mjs'
import { expect, it } from 'vitest'
import { JSDOM } from 'jsdom'
import { readFileSync } from 'node:fs'
import { runInContext } from 'node:vm'

const asset = name => readFileSync(new URL(`../../lib/dashboard/assets/${name}`, import.meta.url), 'utf8')
const record = { id: 'jira:5001', key: 'SYN-5001', stream: 'rtt', kind: 'verification', revision: 2,
  rawValue: 'ai-verify-failed', effectiveValue: 'ai-verify-pass', eventTime: '2026-10-27T01:00:00Z',
  eligibility: { state: 'included', reason: 'Authoritative verification time recorded.' },
  conflict: { active: true, rawValue: 'ai-verify-failed', effectiveValue: 'ai-verify-pass' },
  evidence: { sourceId: 'verification-5001', sourcePath: 'retained/source.json',
    sourceSha256: 'a'.repeat(64), sourceRef: 'evidence/SYN-5001.json' },
  identity: { state: 'qualified', recordId: 'jira:5001', providerId: null,
    reason: 'Immutable provider ID is not recorded; retained logical identity preserved.' },
  summary: { passed: 1, failed: 0, blocked: 0, timed: 1, untimed: 0 },
  sourceRevisions: [{ revision: 1, sourceId: 'verification-5001' }],
  history: [{ revision: 2, mutationId: 'owner-pass', action: 'correct', value: 'ai-verify-pass',
    reason: 'Owner verified the fix.', committedAt: '2026-10-27T04:00:00Z' }] }

it('renders a real retained record with source evidence, effective summary, conflict and history', async () => {
  const dom = new JSDOM(asset('index.html'), { runScripts: 'outside-only', url: 'http://127.0.0.1:8117' })
  dom.window.fetch = async url => {
    expect(String(url)).toBe('/api/records')
    return { ok: true, json: async () => ({ records: [record, { ...record, id: 'feature:5001', key: 'FEATURE-5001',
      stream: 'feature-testing' }] }) }
  }
  try {
    const context = dom.getInternalVMContext()
    runInContext(asset('render.js'), context)
    runInContext(asset('record-view.js'), context)
    runInContext(asset('record-ui.js'), context)
    await new Promise(resolve => setTimeout(resolve, 0))

    const detail = dom.window.document.getElementById('record-detail').textContent
    expect(detail).toContain('SYN-5001')
    expect(detail).toContain('ai-verify-failed')
    expect(detail).toContain('ai-verify-pass')
    expect(detail).toContain('1 passed')
    expect(detail).toContain('retained/source.json')
    expect(detail).toContain('Immutable provider ID is not recorded')
    expect(detail).toContain('Source changed while owner correction remains effective')
    expect(detail).toContain('Owner verified the fix.')
    expect(dom.window.document.querySelector('#correction-reason[required]')).not.toBeNull()
    expect(dom.window.document.getElementById('record-list').textContent).not.toContain('FEATURE-5001')
  } finally { dom.window.close() }
})

it('keeps a failed correction draft and reason available for retry', async () => {
  const initial = { ...record, revision: 1, rawValue: 'ai-verify-failed', effectiveValue: 'ai-verify-failed',
    conflict: { active: false }, history: [], summary: { passed: 0, failed: 1, blocked: 0, timed: 1, untimed: 0 } }
  const dom = new JSDOM(asset('index.html'), { runScripts: 'outside-only', url: 'http://127.0.0.1:8117' })
  let calls = 0
  dom.window.fetch = async () => ++calls === 1 ? { ok: true, json: async () => ({ records: [initial] }) } :
    { ok: false, status: 503, json: async () => ({ error: 'SAVE_UNAVAILABLE', retryable: true }) }
  try {
    const context = dom.getInternalVMContext()
    runInContext(asset('render.js'), context)
    runInContext(asset('record-view.js'), context)
    runInContext(asset('record-ui.js'), context)
    await new Promise(resolve => setTimeout(resolve, 0))
    const reason = dom.window.document.getElementById('correction-reason')
    reason.value = 'Keep this explanation for retry.'
    dom.window.document.getElementById('correction-value').value = 'ai-verify-pass'
    dom.window.document.getElementById('correction-form').dispatchEvent(new dom.window.Event('submit', {
      bubbles: true, cancelable: true,
    }))
    await new Promise(resolve => setTimeout(resolve, 0))

    expect(dom.window.document.getElementById('record-status').textContent).toContain('Save failed')
    expect(reason.value).toBe('Keep this explanation for retry.')
  } finally { dom.window.close() }
})

function baseRecord(id, outcome) {
  return { ...record, id, key: id, revision: 1, rawValue: outcome, effectiveValue: outcome,
    conflict: { active: false }, history: [], summary: { passed: 0,
      failed: outcome === 'ai-verify-failed' ? 1 : 0, blocked: outcome === 'ai-verify-blocked' ? 1 : 0,
      timed: 1, untimed: 0 } }
}
function startUi(dom) {
  const context = dom.getInternalVMContext()
  runInContext(asset('render.js'), context)
  runInContext(asset('record-view.js'), context)
  runInContext(asset('record-ui.js'), context)
}
const settle = () => new Promise(resolve => setTimeout(resolve, 0))

it('scopes failed drafts and stable retry mutation identities to their record', async () => {
  const dom = new JSDOM(asset('index.html'), { runScripts: 'outside-only', url: 'http://127.0.0.1:8117' })
  const posts = []
  dom.window.fetch = async (url, options) => {
    if (!options) return { ok: true, json: async () => ({ records: [
      baseRecord('A', 'ai-verify-failed'), baseRecord('B', 'ai-verify-blocked'),
    ] }) }
    posts.push({ url, body: JSON.parse(options.body) })
    return { ok: false, status: 503, json: async () => ({ error: 'SAVE_UNAVAILABLE', retryable: true }) }
  }
  try {
    startUi(dom); await settle()
    const document = dom.window.document
    document.getElementById('correction-value').value = 'ai-verify-pass'
    document.getElementById('correction-reason').value = 'Reason only for A'
    document.getElementById('correction-form').dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }))
    await settle()

    document.querySelector('[data-record-id="B"]').click()
    expect(document.getElementById('correction-value').value).toBe('ai-verify-blocked')
    expect(document.getElementById('correction-reason').value).toBe('')
    document.querySelector('[data-record-id="A"]').click()
    expect(document.getElementById('correction-value').value).toBe('ai-verify-pass')
    expect(document.getElementById('correction-reason').value).toBe('Reason only for A')
    document.getElementById('correction-form').dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }))
    await settle()

    expect(posts.map(post => post.url)).toEqual([
      '/api/record-identities/v1-A/corrections', '/api/record-identities/v1-A/corrections',
    ])
    expect(posts[1].body.mutationId).toBe(posts[0].body.mutationId)
  } finally { dom.window.close() }
})

it('keeps an in-flight response attached to its originating record after selection changes', async () => {
  const dom = new JSDOM(asset('index.html'), { runScripts: 'outside-only', url: 'http://127.0.0.1:8117' })
  let resolvePost
  dom.window.fetch = async (_url, options) => {
    if (!options) return { ok: true, json: async () => ({ records: [
      baseRecord('A', 'ai-verify-failed'), baseRecord('B', 'ai-verify-blocked'),
    ] }) }
    return new Promise(resolve => { resolvePost = resolve })
  }
  try {
    startUi(dom); await settle()
    const document = dom.window.document
    document.getElementById('correction-value').value = 'ai-verify-pass'
    document.getElementById('correction-reason').value = 'In-flight reason for A'
    document.getElementById('correction-form').dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }))
    document.querySelector('[data-record-id="B"]').click()
    expect(document.getElementById('record-detail').textContent).toContain('B')
    expect(document.getElementById('correction-value').value).toBe('ai-verify-blocked')
    expect(document.getElementById('correction-reason').value).toBe('')

    resolvePost({ ok: false, status: 503, json: async () => ({ error: 'SAVE_UNAVAILABLE', retryable: true }) })
    await settle()
    expect(document.getElementById('record-detail').textContent).toContain('B')
    expect(document.getElementById('record-status').textContent).not.toContain('Save failed')
    document.querySelector('[data-record-id="A"]').click()
    expect(document.getElementById('record-status').textContent).toContain('Save failed')
    expect(document.getElementById('correction-reason').value).toBe('In-flight reason for A')
  } finally { dom.window.close() }
})

it('lists captured native Feature executions read-only while excluding generic Feature copies', async () => {
  const fixture = nativeFixture()
  writeRun(fixture.plansRoot, { start: '2026-10-27 23:55', state: '**running** (TC-13)' })
  const executor = createSyncExecutor({ ...fixture, sync: { rtt: null, github: null, rca: null, feature: fixture.feature } })
  const dom = new JSDOM(asset('index.html'), { runScripts: 'outside-only', url: 'http://127.0.0.1:8117' })
  try {
    executor.start(request()); expect((await settleSync(executor)).state).toBe('succeeded')
    const native = listRetainedRecords({ dbPath: fixture.appDbPath }).find(record => record.kind === 'feature-execution')
    dom.window.fetch = async (url, options) => {
      expect(String(url)).toBe('/api/records'); expect(options).toBeUndefined()
      return { ok: true, json: async () => ({ records: [native,
        { ...native, id: 'generic-copy', key: 'GENERIC-COPY', sourceRevisions: [] },
        { ...record, id: 'generic-feature', key: 'GENERIC-FEATURE', stream: 'feature-testing' }] }) }
    }
    const context = dom.getInternalVMContext()
    runInContext(asset('render.js'), context)
    runInContext(asset('feature-execution/view.js'), context)
    runInContext(asset('record-view.js'), context)
    runInContext(asset('record-ui.js'), context)
    await settle()
    const document = dom.window.document, listing = document.getElementById('record-list').textContent
    expect(listing).toContain('BCIN-1/run-a')
    expect(listing).not.toContain('GENERIC-COPY')
    expect(listing).not.toContain('GENERIC-FEATURE')
    const detail = document.getElementById('record-detail').textContent
    expect(detail).toContain('Read-only Feature Run / Summary')
    expect(detail).toContain('2026-10-27T15:55:00.000Z')
    expect(detail).toContain(native.rawValue.sourceHash)
    expect(detail).toContain('"notRun":1')
    expect(document.getElementById('correction-form').hidden).toBe(true)
  } finally { dom.window.close(); executor.close(); fixture.dispose() }
})
