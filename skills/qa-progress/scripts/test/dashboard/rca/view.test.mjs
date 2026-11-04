import { afterEach, expect, it } from 'vitest'
import { mkdtempSync, realpathSync, readFileSync, rmSync } from 'node:fs'
import { JSDOM } from 'jsdom'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { syntheticStageSource } from './fixtures/stages.mjs'
import { projectCalendar } from '../../../lib/dashboard/calendar/projection.mjs'
import { calendarRange } from '../../../lib/dashboard/calendar/dates.mjs'
const asset = name => readFileSync(new URL(`../../../lib/dashboard/assets/${name}`, import.meta.url), 'utf8')
it('offers independent RCA membership and stage visibility and a focused membership evidence region', () => {
  const dom = new JSDOM(asset('index.html')), document = dom.window.document
  try {
    expect(document.querySelector('[name="metric"][value="rca-membership"]')).not.toBeNull()
    expect(document.querySelector('[name="metric"][value="rca-stages"]')).not.toBeNull()
    expect(document.querySelector('#rca-range')).not.toBeNull()
  } finally { dom.window.close() }
})
it('renders candidate-free stages as unavailable with four gaps and no RTT outcomes, and labels synthetic consumer evidence', async () => {
  const { projectCalendar } = await import('../../../lib/dashboard/calendar/projection.mjs')
  const { calendarRange } = await import('../../../lib/dashboard/calendar/dates.mjs')
  const dom = new JSDOM(asset('index.html'), { runScripts: 'outside-only' })
  try {
    for (const name of ['render.js','calendar-json-display.js','calendar-sources.js','rca/view.js','layout/trend-chart.js', 'layout/kpi.js', 'layout/evidence-table.js', 'calendar-view.js']) dom.window.eval(asset(name))
    const data = projectCalendar({ records: [], sources: [], range: calendarRange('2026-10-25','2026-10-27') })
    dom.window.qaCalendarView.render(data, { areas: ['rca'], metrics: ['rca-membership','rca-stages'] }, dom.window.document)
    const panel = dom.window.document.getElementById('rca-range')
    expect(panel.textContent).toContain('No authoritative four-stage source')
    expect(panel.querySelectorAll('.rca-populations dd')).toHaveLength(4)
    expect([...panel.querySelectorAll('.rca-populations dd')].map(node => node.textContent)).toEqual(['—','—','—','—'])
    expect(dom.window.document.querySelectorAll('.day-group')).toHaveLength(3)
    expect(dom.window.document.querySelector('[data-area-card="rca"]').textContent).not.toContain('passed')
  } finally { dom.window.close() }
})
it('a candidate approval artifact link never claims posting', () => {
  const dom = new JSDOM(asset('index.html'), { runScripts: 'outside-only' })
  try {
    for (const name of ['render.js','rca/view.js']) dom.window.eval(asset(name))
    const stages = { designation: 'Synthetic native-stage consumer fixture; no production authority', events: [{
      stage: 'candidate-approved', nativeEventId: 'approval', revision: 1, issueId: '1', episodeId: 'e1',
      summary: 'Approval evidence', link: 'https://synthetic.example.test/approval' }], excluded: [], populations: {} }
    dom.window.qaRcaView.render({ membership: { scopes: [] }, stages }, dom.window.document, false, true)
    expect(dom.window.document.querySelector('#rca-range a').textContent).toBe('Stage artifact')
  } finally { dom.window.close() }
})

const roots = [], windows = []
afterEach(() => {
  windows.splice(0).forEach(window => window.close())
  roots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true }))
})
function syntheticSource(mode) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'rca-view-'))); roots.push(root)
  const original = syntheticStageSource(root, mode)
  return { id: original.id, path: original.path, sha256: original.sha256, envelope: original }
}
function rendered(sources = [], end = '2026-10-27', metrics = ['rca-stages']) {
  const view = projectCalendar({ records: [], sources, range: calendarRange('2026-10-25', end) })
  const dom = new JSDOM(asset('index.html'), { runScripts: 'outside-only' }); windows.push(dom.window)
  for (const name of ['render.js','calendar-json-display.js','calendar-sources.js','rca/view.js','layout/trend-chart.js', 'layout/kpi.js', 'layout/evidence-table.js', 'calendar-view.js']) dom.window.eval(asset(name))
  dom.window.qaCalendarView.render(view, { areas: ['rca'], metrics }, dom.window.document)
  return { view, document: dom.window.document }
}
it('renders four actual daily stage series, true empty-day zeros and every day’s contributing event evidence', () => {
  const { view, document } = rendered([syntheticSource()])
  const series = [...document.querySelectorAll('#trends .rca-series')]
  expect(series).toHaveLength(4)
  for (const chart of series) {
    expect([...chart.querySelectorAll('.rca-slot')].map(slot => [slot.dataset.date, slot.dataset.value]))
      .toEqual([['2026-10-25','1'], ['2026-10-26','0'], ['2026-10-27','0']])
    expect(chart.querySelectorAll('circle')).toHaveLength(3)
    expect(chart.querySelectorAll('.rca-segment')).toHaveLength(2)
    expect(chart.textContent).toContain('recorded stage events')
  }
  const groups = [...document.querySelectorAll('.day-group')]
  for (const event of view.days[0].rca.events) {
    expect(groups[0].textContent).toContain(event.nativeEventId)
    for (const fact of [event.summary, event.episodeId, event.artifactId, event.eventTime, event.proofRef.path, event.proofRef.sha256])
      expect(groups[0].textContent).toContain(fact)
  }
  // M2: a day's contributing events are its evidence-table rows, each with the full event trace.
  expect(groups[0].querySelectorAll('tr.evidence-row[data-area="RCA"]')).toHaveLength(4)
  expect(groups[0].querySelectorAll('.evidence-rca li')).toHaveLength(4)
  expect(groups[1].querySelectorAll('tr.evidence-row[data-area="RCA"]')).toHaveLength(0)
  expect(groups[0].querySelector('a').href).toBe('https://synthetic.example.test/browse/SYN-1')
  expect(document.querySelector('#trends').textContent).toContain('Synthetic')
})
it('keeps a missing stage/day as a labelled gap without bridging it or discarding eligible contributors', () => {
  const source = syntheticSource(), evidence = source.envelope.rcaStageEvidence
  evidence.coverage = evidence.coverage.flatMap(claim => claim.stage !== 'posted' ? [claim] : [
    { ...claim, window: { ...claim.window, end: '2026-10-25T16:00:00Z' } },
    { ...claim, window: { ...claim.window, start: '2026-10-26T16:00:00Z' } },
  ])
  const { document } = rendered([source])
  const chart = document.querySelector('.rca-series[data-stage="posted"]')
  expect([...chart.querySelectorAll('.rca-slot')].map(slot => slot.dataset.value)).toEqual(['1','gap','0'])
  expect(chart.querySelectorAll('circle')).toHaveLength(2)
  expect(chart.querySelectorAll('.rca-segment')).toHaveLength(0)
  expect(chart.textContent).toContain('2026-10-26: unavailable')
  expect(document.querySelector('.rca-contributors').textContent).toContain('synthetic-event-2')
})
it('preserves production gaps, one-day overview and independent stage visibility without plotting membership', () => {
  const production = rendered()
  expect(production.document.querySelectorAll('#trends .rca-series')).toHaveLength(4)
  expect(production.document.querySelectorAll('#trends circle')).toHaveLength(0)
  expect(production.document.querySelectorAll('#trends .rca-gap')).toHaveLength(12)
  expect(production.document.querySelector('#trends').textContent).not.toContain('current selector members')
  const one = rendered([syntheticSource()], '2026-10-25')
  expect(one.document.querySelector('#trends').innerHTML).toBe('')
  expect(one.document.querySelector('#overview .metric-card')).not.toBeNull()
  const hidden = rendered([syntheticSource()], '2026-10-27', ['rca-membership'])
  expect(hidden.document.querySelector('#trends').innerHTML).toBe('')
  expect(hidden.document.querySelectorAll('.rca-contributors')).toHaveLength(0)
})
it('keeps untimed and competing evidence separate, inspectable once, and escapes untrusted event text and links', () => {
  const source = syntheticSource(), evidence = source.envelope.rcaStageEvidence
  const posted = evidence.events[2]
  evidence.events = [...evidence.events, { ...posted, stage: 'draft-approved', summary: '<img src=x onerror=alert(1)>' },
    { ...posted, nativeEventId: 'untimed', eventTime: null, link: 'javascript:alert(1)' }]
  evidence.proofs = [...evidence.proofs, { ...evidence.proofs[2], nativeEventId: 'untimed' }]
  const { document } = rendered([source])
  expect(document.querySelector('.rca-excluded').textContent).toContain('NATIVE_REVISION_AMBIGUOUS')
  expect(document.querySelector('.rca-excluded').textContent).toContain('draft approved')
  expect(document.querySelector('.rca-excluded').textContent).toContain('EVENT_TIME_MISSING')
  expect(document.querySelector('.rca-excluded').textContent).toContain('<img src=x onerror=alert(1)>')
  expect(document.querySelectorAll('.rca-excluded img, .rca-excluded [href^="javascript:"]')).toHaveLength(0)
  expect(document.querySelector('#daily-groups').textContent).not.toContain('untimed / revision')
  expect(document.querySelector('#daily-groups').textContent).not.toContain('NATIVE_REVISION_AMBIGUOUS')
})
it('explains stage-specific coverage, retained contributors and last complete age without leaking unescaped source text', () => {
  const source = syntheticSource(), evidence = source.envelope.rcaStageEvidence
  evidence.coverage = [...evidence.coverage, { ...evidence.coverage[2], read: 'partial',
    observedAt: '2026-11-03T01:00:00Z', gaps: [{ code: '<img src=x onerror=alert(1)>' }] }]
  const { document } = rendered([source])
  const panel = document.querySelector('#rca-range')
  expect(panel.textContent).toContain('CURRENT_COVERAGE_PARTIAL')
  expect(panel.textContent).toContain('Last complete')
  expect(panel.textContent).toContain('2026-11-01T01:00:00Z')
  expect(panel.textContent).toContain('2 days')
  expect(panel.textContent).toContain('Retained eligible events: 1')
  expect(panel.textContent).toContain('Inspect the original stage population proof')
  expect(panel.querySelectorAll('img')).toHaveLength(0)
  const chart = document.querySelector('.rca-series[data-stage="posted"]')
  expect(chart.textContent).toContain('CURRENT_COVERAGE_PARTIAL')
  expect(chart.querySelectorAll('.rca-segment')).toHaveLength(0)
})
it.each([null, 'invalid', { path: 'invalid' }, [null]])('keeps malformed retained proof %j inspectable without a renderer crash', proofRefs => {
  const source = syntheticSource()
  source.envelope.rcaStageEvidence.coverage = source.envelope.rcaStageEvidence.coverage.map(c => ({ ...c, proofRefs }))
  const { document } = rendered([source])
  expect(document.querySelector('#rca-range').textContent).toContain('COVERAGE_PROOF_REFS_INVALID')
  expect(document.querySelector('.rca-contributors').textContent).toContain('synthetic-event-0')
})

it.each(['unorderable', 'identity'])('renders both %s meanings with their own facts and qualified gaps while unrelated stages remain zero', mode => {
  const source = syntheticSource(mode), { document } = rendered([source])
  const excluded = document.querySelector('.rca-excluded')
  expect(excluded.textContent).toContain('NATIVE_EVENT_IDENTITY_MISSING')
  for (const event of source.envelope.rcaStageEvidence.events) {
    for (const fact of [event.nativeEventId ?? 'Unavailable', event.summary, event.stage.replaceAll('-', ' '), event.eventTime,
      event.artifactId, event.proofRef.path, event.proofRef.sha256]) expect(excluded.textContent).toContain(fact)
  }
  for (const stage of ['posted', 'draft-approved']) {
    const chart = document.querySelector(`.rca-series[data-stage="${stage}"]`)
    expect([...chart.querySelectorAll('.rca-slot')].map(slot => slot.dataset.value)).toEqual(['gap', 'gap', 'gap'])
    expect(chart.querySelectorAll('.rca-segment, circle')).toHaveLength(0)
  }
  for (const stage of ['candidate-approved', 'knowledge-collected'])
    expect([...document.querySelectorAll(`.rca-series[data-stage="${stage}"] .rca-slot`)].map(slot => slot.dataset.value)).toEqual(['0', '0', '0'])
  expect(document.querySelectorAll('.rca-contributors b')).toHaveLength(0)
  expect(document.querySelector('.rca-contributors').textContent).toContain('No eligible timed events')
})
