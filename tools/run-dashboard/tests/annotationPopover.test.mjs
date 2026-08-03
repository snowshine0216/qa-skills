import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { JSDOM } from 'jsdom'
import { buildRunDetail } from '../../../lib/run-trace/dashboard/viewModel.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const PAGE = join(HERE, '..', 'static', 'dashboard.html')

const REPORT = {
  report_schema_version: 1,
  generated_at: '2026-08-02T00:00:00.000Z',
  run: { skill: 'qa-browser-test', feature: 'BCIN-8194', run_id: '20260801T081000Z-f3033c81', status: 'finalized' },
  stages: [{
    gate: 'init', stage: 'init', index: 0, post_completion: false, ran: true, outcome: 'closed',
    attempts: [{
      attempt: 1, key: 'init::1', outcome: 'closed', traced: true,
      opened_at: '2026-08-01T08:10:00.000Z', ended_at: '2026-08-01T08:10:01.000Z', duration_ms: 1000,
      steps: { ok: 1, failed: 0, skipped: 0 }, gates: { pass: 0, fail: 0, not_yet_evaluated: 0 },
      artifacts: { declared_in: 0, declared_out: 0, missing_out: 0 }, llm_calls: { total: 0, without_output: 0 },
    }],
  }],
  artifacts: [], llm_calls: [],
  errors: { failed_stages: [], gate_failures: [], steps_by_path: [] },
  metrics: {},
  completeness: { verdict: 'pass', evaluated: true, reason: null, violations: [] },
  trace_health: { lines_total: 2, unparsable_lines: 0, write_failures: [] },
}

let win

beforeAll(() => {
  win = new JSDOM(readFileSync(PAGE, 'utf8'), { runScripts: 'dangerously', url: 'http://localhost/' }).window
})

beforeEach(() => {
  win.closeAnnotationPopover()
  win.document.querySelectorAll('[data-test-host]').forEach((node) => node.remove())
  win.document.querySelectorAll('.ph,.ann-popover').forEach((node) => node.remove())
  win.eval('state.annotations = null; state.annotationRefreshIssued = 0; state.annotationRefreshApplied = 0')
  win.fetch = async (url) => {
    if (String(url).startsWith('/api/run/')) return jsonResponse({ annotations: win.eval('state.annotations') })
    throw new Error('unexpected URL ' + url)
  }
})

const detail = () => buildRunDetail({ report: REPORT })
const setAnnotations = (annotations) => win.eval(`state.annotations = ${JSON.stringify(annotations)}`)
const setDetail = (value) => win.eval(`state.detail = ${JSON.stringify(value)}`)
const flush = () => new Promise((resolve) => win.setTimeout(resolve, 0))
const jsonResponse = (value, status = 200) => new Response(JSON.stringify(value), {
  status, headers: { 'content-type': 'application/json' },
})

describe('phase annotation entry', () => {
  it('keeps annotation actions unavailable until the current target refresh completes', async () => {
    const view = detail()
    setAnnotations({ by_target: {}, totals: { total: 0 }, unparsable_lines: 0 })
    let resolveRefresh
    win.fetch = () => new Promise((resolve) => { resolveRefresh = resolve })
    const row = win.phaseRow(view.run, view.phases[0])
    win.document.body.appendChild(row)

    row.querySelector('.annotate').click()
    await Promise.resolve()
    const popover = win.document.querySelector('.ann-popover')

    expect(popover.textContent).toContain('Refreshing annotations')
    expect(popover.querySelector('.ann-popover-new')).toBeNull()

    resolveRefresh(jsonResponse({ annotations: { by_target: {}, totals: { total: 0 }, unparsable_lines: 0 } }))
    await flush()

    expect(popover.textContent).not.toContain('Refreshing annotations')
    expect(popover.querySelector('.ann-popover-new')).not.toBeNull()
  })

  it('opens a left-anchored chooser without scrolling or focusing an editor', async () => {
    const view = detail()
    const row = win.phaseRow(view.run, view.phases[0])
    win.document.body.appendChild(row)
    const header = row.querySelector('.ph-hd')
    const button = header.querySelector('.annotate')
    const scrollBefore = win.scrollY

    expect(header.firstElementChild).toBe(button)

    button.click()
    await flush()

    const popover = win.document.querySelector('.ann-popover')
    expect(popover).not.toBeNull()
    expect(popover.querySelector('textarea')).toBeNull()
    expect(win.scrollY).toBe(scrollBefore)
    expect(win.document.activeElement).not.toBe(popover.querySelector('textarea'))
  })

  it('opens a blank editor only after New annotation is chosen', async () => {
    const view = detail()
    const row = win.phaseRow(view.run, view.phases[0])
    win.document.body.appendChild(row)

    row.querySelector('.annotate').click()
    await flush()
    win.document.querySelector('.ann-popover-new').click()
    await flush()

    const body = win.document.querySelector('.ann-popover textarea')
    expect(body).not.toBeNull()
    expect(body.value).toBe('')
    expect(win.document.activeElement).toBe(body)
  })

  it('lists every current annotation and edits the selected one with its values prefilled', async () => {
    const view = detail()
    const target = { kind: 'phase', ref: 'init', label: 'init' }
    const records = [
      {
        annotation_id: 'ann-older', severity: 'note', body: 'older observation', author: 'qa',
        created_at: '2026-08-02T01:00:00.000Z', first_created_at: '2026-08-02T01:00:00.000Z', target,
      },
      {
        annotation_id: 'ann-newer', severity: 'blocker', body: 'newer blocker', author: 'qa',
        created_at: '2026-08-02T02:00:00.000Z', first_created_at: '2026-08-02T02:00:00.000Z', target,
        storage_path: '/repo/output/.annotations/qa-browser-test/BCIN-8194/run.jsonl', storage_line: 7,
      },
    ]
    setAnnotations({ by_target: { 'phase:init': records }, totals: { total: 2 } })
    const row = win.phaseRow(view.run, view.phases[0])
    win.document.body.appendChild(row)

    row.querySelector('.annotate').click()
    await flush()

    const choices = [...win.document.querySelectorAll('.ann-popover-choice')]
    expect(choices).toHaveLength(2)
    expect(choices[0].textContent).toContain('newer blocker')
    expect(choices[0].textContent).toContain('/repo/output/.annotations/qa-browser-test/BCIN-8194/run.jsonl')
    expect(choices[0].textContent).toContain('line 7')
    expect(choices[0].querySelector('button').getAttribute('aria-label')).toContain('2026-08-02 02:00:00Z')
    choices[0].querySelector('button').click()
    await Promise.resolve()

    const editor = win.document.querySelector('.ann-popover')
    expect(editor.querySelector('textarea').value).toBe('newer blocker')
    expect(editor.querySelector('[aria-pressed="true"]').textContent).toBe('blocker')
  })

  it('dismisses by repeated click, Escape, or outside click and restores anchor focus', async () => {
    const view = detail()
    setAnnotations({ by_target: {}, totals: { total: 0 } })
    const row = win.phaseRow(view.run, view.phases[0])
    win.document.body.appendChild(row)
    const button = row.querySelector('.annotate')

    button.click()
    await Promise.resolve()
    expect(button.getAttribute('aria-expanded')).toBe('true')
    button.click()
    await Promise.resolve()
    expect(win.document.querySelector('.ann-popover')).toBeNull()
    expect(button.getAttribute('aria-expanded')).toBe('false')
    expect(win.document.activeElement).toBe(button)

    button.click()
    await Promise.resolve()
    win.document.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(win.document.querySelector('.ann-popover')).toBeNull()
    expect(win.document.activeElement).toBe(button)

    button.click()
    await Promise.resolve()
    win.document.body.dispatchEvent(new win.MouseEvent('pointerdown', { bubbles: true }))
    expect(win.document.querySelector('.ann-popover')).toBeNull()
  })

  it('records a new annotation and returns to the chooser with the saved text', async () => {
    const view = detail()
    const empty = { by_target: {}, totals: { total: 0 }, unparsable_lines: 0 }
    const saved = {
      annotation_id: 'ann-new', severity: 'note', body: 'saved from the popover', author: 'qa',
      created_at: '2026-08-02T03:00:00.000Z', first_created_at: '2026-08-02T03:00:00.000Z',
      target: { kind: 'phase', ref: 'init', label: 'init' },
    }
    const refreshed = { by_target: { 'phase:init': [saved] }, totals: { total: 1 }, unparsable_lines: 0 }
    const posts = []
    setDetail(view)
    setAnnotations(empty)
    win.fetch = async (url, options = {}) => {
      if (url === '/api/annotate') {
        posts.push(JSON.parse(options.body))
        return jsonResponse({ annotation: saved }, 201)
      }
      if (String(url).startsWith('/api/run/')) return jsonResponse({ annotations: refreshed })
      if (url === '/api/index') return jsonResponse({ l0: {} })
      if (url === '/api/annotations') return jsonResponse({ digest: {} })
      throw new Error('unexpected URL ' + url)
    }
    const row = win.phaseRow(view.run, view.phases[0])
    win.document.body.appendChild(row)

    row.querySelector('.annotate').click()
    await flush()
    win.document.querySelector('.ann-popover-new').click()
    await Promise.resolve()
    const body = win.document.querySelector('.ann-popover textarea')
    body.value = 'saved from the popover'
    win.document.querySelector('.ann-popover .save').click()
    await flush()
    await flush()

    expect(posts).toHaveLength(1)
    expect(posts[0].annotation_id).toBeUndefined()
    expect(win.document.querySelector('.ann-popover textarea')).toBeNull()
    expect(win.document.querySelector('.ann-popover').textContent).toContain('saved from the popover')
    expect(win.document.querySelector('.ann-popover-choice.saved').textContent).toContain('saved')
  })

  it('opens a permanent-card annotation in the same anchored floating editor', async () => {
    const view = detail()
    const record = {
      annotation_id: 'ann-card', severity: 'error', body: 'edit this current note', author: 'qa',
      created_at: '2026-08-02T04:00:00.000Z', first_created_at: '2026-08-02T04:00:00.000Z',
      target: { kind: 'phase', ref: 'init', label: 'init' }, revisions: 1,
    }
    setDetail(view)
    setAnnotations({ by_target: { 'phase:init': [record] }, totals: { total: 1 }, unparsable_lines: 0 })
    const rendered = win.annotationRow(view.run, record)
    win.document.body.appendChild(rendered)

    rendered.querySelector('button').click()
    await flush()

    const popover = win.document.querySelector('.ann-popover')
    expect(popover).not.toBeNull()
    expect(popover.querySelector('textarea').value).toBe('edit this current note')
    expect(popover.querySelector('[aria-pressed="true"]').textContent).toBe('error')
    expect(win.document.querySelector('#annotations .ann-editor')).toBeNull()
  })

  it('shows the annotation JSONL physical path and latest line on the permanent row', () => {
    const view = detail()
    const record = {
      annotation_id: 'ann-location', severity: 'error', body: 'located note', author: 'qa', revisions: 2,
      first_created_at: '2026-08-02T01:00:00.000Z',
      storage_path: '/repo/output/.annotations/qa-browser-test/BCIN-8194/run.jsonl',
      storage_line: 10,
      target: { kind: 'phase', ref: 'init', label: 'init' },
    }
    const rendered = win.annotationRow(view.run, record)
    expect(rendered.textContent).toContain(record.storage_path)
    expect(rendered.textContent).toContain('line 10')
  })

  it('places run, error, and artifact annotation controls on the left edge of their action areas', () => {
    const view = detail()
    setAnnotations({ by_target: {}, totals: { total: 0 }, unparsable_lines: 0 })

    const runCard = win.annotationCard(view.run)
    expect(runCard.querySelector('.card-hd').firstElementChild).toBe(runCard.querySelector('.annotate'))

    const error = win.errorBlock(view.run, {
      key: 'init::1', ts: '2026-08-02T05:00:00.000Z', error: 'recorded failure',
    })
    expect(error.querySelector('.err-hd').firstElementChild).toBe(error.querySelector('.annotate'))

    const host = win.document.createElement('div')
    host.dataset.testHost = 'artifact-controls'
    const artifacts = win.document.createElement('div')
    artifacts.id = 'artifacts'
    const count = win.document.createElement('span')
    count.id = 'artcount'
    host.append(artifacts, count)
    win.document.body.append(host)
    setDetail({
      ...view,
      artifacts: [{
        path: '/runs/evidence.md', rel_path: 'evidence.md', name: 'evidence.md', origin: 'declared',
        touched_by: [], bytes: 10, missing: false,
      }],
      artifact_totals: { total: 1 }, artifact_scan: { ran: true },
    })
    win.renderArtifacts()
    const artifactRow = artifacts.querySelector('tbody tr')
    expect(artifactRow.firstElementChild.querySelector('.annotate')).not.toBeNull()
  })

  it('renders neutral artifact applicability and its source in the main table', () => {
    const view = detail()
    const host = win.document.createElement('div')
    host.dataset.testHost = 'artifact-applicability'
    host.innerHTML = '<div id="artifacts"></div><span id="artcount"></span>'
    win.document.body.appendChild(host)
    setDetail({
      ...view,
      artifacts: [{
        path: '/runs/v3_user_feedback.md', rel_path: 'v3_user_feedback.md', name: 'v3_user_feedback.md',
        origin: 'referenced', touched_by: [{ key: 'user_plan_approval::1' }], bytes: null,
        artifact_state: 'skipped', artifact_state_source: 'trace', missing: false,
        applicability_reason: '--skip-confirm accepted the snapshot',
        activation_condition: 'operator rejects snapshot', impact: 'none', causality: null,
      }],
      artifact_totals: { total: 1 }, artifact_scan: { ran: true },
    })

    win.renderArtifacts()

    const cells = [...host.querySelectorAll('tbody td')].map((cell) => cell.textContent)
    expect(cells).toContain('referenced')
    expect(cells).toContain('user_plan_approval::1')
    expect(cells).toContain('skipped')
    expect(cells.at(-1)).toContain('source: trace')
    expect(cells.at(-1)).toContain('reason: --skip-confirm accepted the snapshot')
    expect(cells.at(-1)).toContain('activation: operator rejects snapshot')
    expect(cells.at(-1)).toContain('impact: none')
    expect(cells.at(-1)).not.toBe('—')
  })

  it('refreshes current annotations when the chooser opens', async () => {
    const view = detail()
    const target = { kind: 'phase', ref: 'init', label: 'init' }
    const stale = {
      annotation_id: 'ann-current', severity: 'note', body: 'stale text', author: 'qa',
      created_at: '2026-08-02T01:00:00.000Z', first_created_at: '2026-08-02T01:00:00.000Z', target,
    }
    const fresh = { ...stale, body: 'fresh text from server', created_at: '2026-08-02T06:00:00.000Z' }
    setDetail(view)
    setAnnotations({ by_target: { 'phase:init': [stale] }, totals: { total: 1 }, unparsable_lines: 0 })
    win.fetch = async (url) => {
      if (String(url).startsWith('/api/run/')) {
        return jsonResponse({ annotations: { by_target: { 'phase:init': [fresh] }, totals: { total: 1 }, unparsable_lines: 0 } })
      }
      throw new Error('unexpected URL ' + url)
    }
    const row = win.phaseRow(view.run, view.phases[0])
    win.document.body.appendChild(row)

    row.querySelector('.annotate').click()
    await flush()

    expect(win.document.querySelector('.ann-popover').textContent).toContain('fresh text from server')
    expect(win.document.querySelector('.ann-popover').textContent).not.toContain('stale text')
  })

  it('refreshes a permanent-card Edit by annotation id before editing', async () => {
    const view = detail()
    const target = { kind: 'phase', ref: 'init', label: 'init' }
    const stale = {
      annotation_id: 'ann-edit-fresh', severity: 'note', body: 'stale edit body', author: 'qa', revisions: 1,
      created_at: '2026-08-02T01:00:00.000Z', first_created_at: '2026-08-02T01:00:00.000Z', target,
    }
    const fresh = { ...stale, severity: 'blocker', body: 'concurrently corrected body', created_at: '2026-08-02T07:00:00.000Z' }
    setDetail(view)
    setAnnotations({ by_target: { 'phase:init': [stale] }, totals: { total: 1 }, unparsable_lines: 0 })
    win.fetch = async (url) => {
      if (String(url).startsWith('/api/run/')) {
        return jsonResponse({ annotations: { by_target: { 'phase:init': [fresh] }, totals: { total: 1 }, unparsable_lines: 0 } })
      }
      throw new Error('unexpected URL ' + url)
    }
    const rendered = win.annotationRow(view.run, stale)
    win.document.body.appendChild(rendered)

    rendered.querySelector('button').click()
    await flush()

    const popover = win.document.querySelector('.ann-popover')
    expect(popover.querySelector('textarea').value).toBe('concurrently corrected body')
    expect(popover.querySelector('[aria-pressed="true"]').textContent).toBe('blocker')
  })

  it('places the popover on the roomier side and caps it to available viewport space', async () => {
    const view = detail()
    setAnnotations({ by_target: {}, totals: { total: 0 }, unparsable_lines: 0 })
    win.fetch = async () => { throw new Error('offline for positioning test') }
    const row = win.phaseRow(view.run, view.phases[0])
    win.document.body.appendChild(row)
    const button = row.querySelector('.annotate')
    button.getBoundingClientRect = () => ({ left: 100, right: 124, top: 700, bottom: 724, width: 24, height: 24 })

    button.click()
    await Promise.resolve()

    const popover = win.document.querySelector('.ann-popover')
    expect(popover.style.maxHeight).toBe('560px')
    expect(Number.parseFloat(popover.style.top)).toBeLessThan(700)
    expect(Number.parseFloat(popover.style.top)).toBeGreaterThanOrEqual(8)
  })

  it('closes and focuses the main view when its anchor disappears', async () => {
    const view = detail()
    setAnnotations({ by_target: {}, totals: { total: 0 }, unparsable_lines: 0 })
    win.fetch = async () => { throw new Error('offline for focus fallback test') }
    const row = win.phaseRow(view.run, view.phases[0])
    win.document.body.appendChild(row)
    row.querySelector('.annotate').click()
    await flush()
    win.document.querySelector('.ann-popover-new').click()
    await Promise.resolve()
    expect(win.document.activeElement.tagName).toBe('TEXTAREA')

    row.remove()
    await flush()

    expect(win.document.querySelector('.ann-popover')).toBeNull()
    expect(win.document.activeElement).toBe(win.document.querySelector('main'))
  })

  it('preserves entered text and re-enables Save when the POST fails', async () => {
    const view = detail()
    setAnnotations({ by_target: {}, totals: { total: 0 }, unparsable_lines: 0 })
    win.fetch = async (url) => {
      if (url === '/api/annotate') return jsonResponse({ detail: 'write refused' }, 500)
      if (String(url).startsWith('/api/run/')) return jsonResponse({ annotations: { by_target: {}, totals: { total: 0 } } })
      throw new Error('unexpected URL ' + url)
    }
    const row = win.phaseRow(view.run, view.phases[0])
    win.document.body.appendChild(row)
    row.querySelector('.annotate').click()
    await flush()
    win.document.querySelector('.ann-popover-new').click()
    await Promise.resolve()
    const body = win.document.querySelector('.ann-popover textarea')
    body.value = 'do not lose this text'
    const save = win.document.querySelector('.ann-popover .save')

    save.click()
    await flush()

    expect(win.document.querySelector('.ann-popover textarea').value).toBe('do not lose this text')
    expect(save.disabled).toBe(false)
    expect(win.document.querySelector('#failure').textContent).toContain('write refused')
  })

  it('reports committed refresh failure without offering a duplicate resubmission', async () => {
    const view = detail()
    setAnnotations({ by_target: {}, totals: { total: 0 }, unparsable_lines: 0 })
    const saved = {
      annotation_id: 'ann-committed', severity: 'note', body: 'already committed', author: 'qa',
      created_at: '2026-08-02T08:00:00.000Z', first_created_at: '2026-08-02T08:00:00.000Z',
      target: { kind: 'phase', ref: 'init', label: 'init' },
    }
    win.fetch = async (url) => {
      if (url === '/api/annotate') return jsonResponse({ annotation: saved }, 201)
      if (String(url).startsWith('/api/run/')) return jsonResponse({ detail: 'refresh unavailable' }, 503)
      if (url === '/api/index') return jsonResponse({ l0: {} })
      if (url === '/api/annotations') return jsonResponse({ digest: {} })
      throw new Error('unexpected URL ' + url)
    }
    const row = win.phaseRow(view.run, view.phases[0])
    win.document.body.appendChild(row)
    row.querySelector('.annotate').click()
    await flush()
    win.document.querySelector('.ann-popover-new').click()
    await Promise.resolve()
    win.document.querySelector('.ann-popover textarea').value = 'already committed'

    win.document.querySelector('.ann-popover .save').click()
    await flush()
    await flush()

    const popover = win.document.querySelector('.ann-popover')
    expect(popover.textContent).toContain('Annotation saved')
    expect(popover.textContent).toContain('Do not submit')
    expect(popover.querySelector('.save')).toBeNull()
  })

  it('discards an older target refresh that resolves after the current one', async () => {
    const view = detail()
    const targetA = { kind: 'phase', ref: 'init', label: 'init' }
    const targetB = { kind: 'artifact', ref: '/runs/evidence.md', label: 'evidence.md' }
    const loaded = {
      by_target: {
        'phase:init': [{
          annotation_id: 'ann-a', severity: 'note', body: 'loaded A', author: 'qa',
          created_at: '2026-08-02T01:00:00.000Z', first_created_at: '2026-08-02T01:00:00.000Z', target: targetA,
        }],
        'artifact:/runs/evidence.md': [{
          annotation_id: 'ann-b', severity: 'note', body: 'loaded B', author: 'qa',
          created_at: '2026-08-02T01:00:00.000Z', first_created_at: '2026-08-02T01:00:00.000Z', target: targetB,
        }],
      },
      totals: { total: 2 }, unparsable_lines: 0,
    }
    setAnnotations(loaded)
    const pending = []
    win.fetch = (url) => new Promise((resolve) => pending.push({ url, resolve }))
    const first = win.annotateButton(view.run, targetA)
    const second = win.annotateButton(view.run, targetB)
    win.document.body.append(first, second)

    first.click()
    second.click()
    const freshB = structuredClone(loaded)
    freshB.by_target['artifact:/runs/evidence.md'][0].body = 'fresh B wins'
    pending[1].resolve(jsonResponse({ annotations: freshB }))
    await flush()
    const staleA = structuredClone(loaded)
    staleA.by_target['phase:init'][0].body = 'late stale A'
    pending[0].resolve(jsonResponse({ annotations: staleA }))
    await flush()

    const popover = win.document.querySelector('.ann-popover')
    expect(popover.textContent).toContain('fresh B wins')
    expect(popover.textContent).not.toContain('late stale A')
  })

  it('does not update the shared annotation store after its popover closes', async () => {
    const view = detail()
    const target = { kind: 'phase', ref: 'init', label: 'init' }
    const loaded = {
      annotation_id: 'ann-guard', severity: 'note', body: 'loaded remains', author: 'qa',
      created_at: '2026-08-02T01:00:00.000Z', first_created_at: '2026-08-02T01:00:00.000Z', target,
    }
    setAnnotations({ by_target: { 'phase:init': [loaded] }, totals: { total: 1 }, unparsable_lines: 0 })
    let resolveRefresh
    win.fetch = () => new Promise((resolve) => { resolveRefresh = resolve })
    const row = win.phaseRow(view.run, view.phases[0])
    win.document.body.appendChild(row)
    const button = row.querySelector('.annotate')

    button.click()
    button.click()
    resolveRefresh(jsonResponse({
      annotations: {
        by_target: { 'phase:init': [{ ...loaded, body: 'closed response must not apply' }] },
        totals: { total: 1 }, unparsable_lines: 0,
      },
    }))
    await flush()

    expect(win.eval("state.annotations.by_target['phase:init'][0].body")).toBe('loaded remains')
  })

  it('keeps the newest coordinated board index and digest when refreshes resolve out of order', async () => {
    const pending = []
    win.fetch = (url) => new Promise((resolve) => pending.push({ url, resolve }))

    const older = win.refreshBoard()
    const newer = win.refreshBoard()
    pending[1].resolve(jsonResponse({ l0: { marker: 'new index' } }))
    await flush()
    pending[2].resolve(jsonResponse({ digest: { marker: 'new digest' } }))
    await newer

    pending[0].resolve(jsonResponse({ l0: { marker: 'old index' } }))
    await flush()
    pending[3].resolve(jsonResponse({ digest: { marker: 'old digest' } }))
    await older

    expect(win.eval('state.l0.marker')).toBe('new index')
    expect(win.eval('state.digest.marker')).toBe('new digest')
  })

  it('refreshes permanent phase counts and annotation rows when the saved popover closes', async () => {
    const view = detail()
    const empty = { by_target: {}, totals: { total: 0 }, unparsable_lines: 0 }
    const saved = {
      annotation_id: 'ann-permanent', severity: 'note', body: 'visible after close', author: 'qa', revisions: 1,
      created_at: '2026-08-02T09:00:00.000Z', first_created_at: '2026-08-02T09:00:00.000Z',
      target: { kind: 'phase', ref: 'init', label: 'init' },
    }
    const refreshed = { by_target: { 'phase:init': [saved] }, totals: { total: 1 }, unparsable_lines: 0 }
    setDetail(view)
    setAnnotations(empty)
    const host = win.document.createElement('div')
    host.dataset.testHost = 'permanent-views'
    host.innerHTML = '<div id="phases"></div><span id="phcount"></span><div id="annotations"></div><span id="anncount"></span>'
    win.document.body.appendChild(host)
    win.renderPhases()
    win.renderAnnotations()
    let runReads = 0
    win.fetch = async (url) => {
      if (url === '/api/annotate') return jsonResponse({ annotation: saved }, 201)
      if (String(url).startsWith('/api/run/')) {
        runReads += 1
        return jsonResponse({ annotations: runReads === 1 ? empty : refreshed })
      }
      if (url === '/api/index') return jsonResponse({ l0: {} })
      if (url === '/api/annotations') return jsonResponse({ digest: {} })
      throw new Error('unexpected URL ' + url)
    }
    const button = host.querySelector('.annotate')

    button.click()
    await flush()
    win.document.querySelector('.ann-popover-new').click()
    await Promise.resolve()
    win.document.querySelector('.ann-popover textarea').value = 'visible after close'
    win.document.querySelector('.ann-popover .save').click()
    await flush()
    await flush()
    win.closeAnnotationPopover()

    expect(host.querySelector('#annotations').textContent).toContain('visible after close')
    expect(host.querySelector('#phases').textContent).toContain('✎ 1')
  })
})

describe('confirmed append-only annotation archive', () => {
  const existing = {
    annotation_id: 'ann-archive', severity: 'error', body: 'email suppression needs review', author: 'qa',
    target: { kind: 'phase', ref: 'phase4a', label: 'phase4a' },
  }
  const run = { skill: 'qa-plan-orchestrator', feature: 'BCIN-8194', run_id: 'run-a' }

  function mount(onSave = () => {}) {
    const editor = win.annotationEditor(run, existing.target, existing, { onSave, onCancel: () => {} })
    win.document.body.appendChild(editor)
    return editor
  }

  it('does not POST on Archive annotation until an explicit confirmation', async () => {
    const saves = []
    const editor = mount((payload) => saves.push(payload))

    editor.querySelector('.archive-annotation').click()
    await flush()

    expect(saves).toEqual([])
    const dialog = win.document.querySelector('.archive-dialog')
    expect(dialog.getAttribute('role')).toBe('alertdialog')
    expect(dialog.textContent).toContain('email suppression needs review')
    expect(dialog.textContent).toContain('audit history')

    dialog.querySelector('.confirm-archive').click()
    await flush()
    expect(saves).toHaveLength(1)
    expect(saves[0]).toMatchObject({ annotation_id: 'ann-archive', retracted: true, body: '' })
  })

  it.each(['Cancel', 'Escape'])('%s preserves the current annotation without a revision', async (action) => {
    const saves = []
    const editor = mount((payload) => saves.push(payload))
    editor.querySelector('.archive-annotation').click()
    await flush()

    if (action === 'Cancel') win.document.querySelector('.archive-dialog .cancel-archive').click()
    else win.document.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))

    expect(saves).toEqual([])
    expect(win.document.querySelector('.archive-dialog')).toBeNull()
    expect(editor.querySelector('textarea').value).toBe(existing.body)
  })
})
