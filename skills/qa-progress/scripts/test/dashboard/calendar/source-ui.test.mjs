import { expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'
import { runInContext } from 'node:vm'

const asset = name => readFileSync(new URL(`../../../lib/dashboard/assets/${name}`, import.meta.url), 'utf8')
const claim = (observedAt, historicalCoverage) => ({ stream: 'rtt',
  populationKey: 'rtt-authoritative-verification-events', read: 'complete', historicalCoverage,
  window: { start: '2026-10-26T16:00:00.000Z', end: '2026-10-27T16:00:00.000Z',
    bounds: '[start,end)', timeZone: 'Asia/Shanghai' }, observedAt,
  knowledgeCutoff: observedAt, proofRefs: [{ path: 'proof.json', sha256: 'a'.repeat(64) }],
  gaps: historicalCoverage === 'complete' ? [] : [{ code: 'current-state-only' }] })

function renderSources(sources) {
  const dom = new JSDOM('<main><div id="mode-heading"></div><div id="overview"></div><div id="trends"></div><div id="daily-groups"></div><div id="untimed"></div><div id="sources"></div></main>',
    { runScripts: 'outside-only' })
  runInContext(asset('calendar-view.js'), dom.getInternalVMContext())
  const rtt = { status: 'partial', reason: 'CURRENT_COVERAGE_PARTIAL', retainedCount: 0,
    numerator: 0, denominator: 0, rate: null, components: { passed: 0, failed: 0, blocked: 0 },
    recordIds: [], exclusions: [], coverage: { status: 'partial',
      reason: 'CURRENT_COVERAGE_PARTIAL', lastComplete: '2026-10-28T00:00:00.000Z', proof: [] } }
  dom.window.qaCalendarView.render({ mode: 'single-day', areas: [{ id: 'rtt', name: 'RTT',
    status: 'supported', unit: 'retained verification records' }], span: { rtt },
  days: [{ date: '2026-10-27', rtt }], untimed: [], sources },
  { areas: ['rtt'], metrics: [] }, dom.window.document)
  return dom
}

function rendered() {
  const source = { id: 'stale-fixture', path: 'source.json', sha256: 'b'.repeat(64),
    envelope: { updatedAt: '2026-10-29T00:00:00.000Z', observedDate: null,
      inputs: [{ path: 'upstream/evidence.json', sha256: 'c'.repeat(64) }],
      downloads: [{ path: 'packages/evidence.zip', sha256: 'd'.repeat(64) }] },
    coverage: { schema: 'qa-progress-calendar-coverage/v1',
      claims: [claim('2026-10-28T00:00:00.000Z', 'complete'),
        claim('2026-10-29T00:00:00.000Z', 'partial')],
      diagnostics: [{ code: 'historical-population-partial',
        action: 'Supply authoritative event history; retain unknown totals.' }] } }
  const missingClock = { id: 'date-only', path: 'date.json', sha256: 'e'.repeat(64),
    envelope: { updatedAt: null, observedDate: '2026-10-26' },
    coverage: { schema: 'qa-progress-calendar-coverage/v1', claims: [], diagnostics: [] } }
  return renderSources([source, missingClock])
}

it('renders source freshness, last-complete cutoff, diagnostic action, and bounded evidence links', () => {
  const dom = rendered()
  try {
    const text = dom.window.document.getElementById('sources').textContent.replace(/\s+/g, ' ')
    expect(text).toContain('Observed at 2026-10-29T00:00:00.000Z')
    expect(text).toContain('Source-reported historical coverage partial')
    expect(text).toContain('Verified complete history for the full metric population.')
    expect(text).toContain('Knowledge cutoff 2026-10-29T00:00:00.000Z')
    expect(text).toContain('Last known complete cutoff 2026-10-28T00:00:00.000Z')
    expect(text).toContain('age at latest observation 1 day')
    expect(text).toContain('Supply authoritative event history; retain unknown totals.')
    expect(text).toContain('Observed date 2026-10-26 (date precision)')
    expect([...dom.window.document.querySelectorAll('#sources a')].map(link => link.getAttribute('href')))
      .toEqual([`/api/evidence?id=stale-fixture&sourcePath=source.json&sourceSha256=${'b'.repeat(64)}`,
        `/api/evidence?id=stale-fixture&sourcePath=source.json&sourceSha256=${'b'.repeat(64)}&input=0`,
        `/api/download?id=stale-fixture&sourcePath=source.json&sourceSha256=${'b'.repeat(64)}&artifact=0`,
        `/api/evidence?id=date-only&sourcePath=date.json&sourceSha256=${'e'.repeat(64)}`])
  } finally { dom.window.close() }
})

it('qualifies a stored contradictory full-population claim without hiding raw evidence', () => {
  const stored = { ...claim('2026-10-28T00:00:00.000Z', 'complete'),
    sourceDefinition: { sourceId: 'ai-verify-pass', parameterVersion: 'ai-verify-pass-query/v1',
      temporalCapability: 'current-state-selected', scopeMatched: true } }
  const source = { id: 'stored-contradiction', path: 'stored.json', sha256: 'f'.repeat(64),
    envelope: { observedAt: '2026-10-28T00:00:00.000Z' },
    coverage: { schema: 'qa-progress-calendar-coverage/v1', claims: [stored],
      diagnostics: [{ code: 'current-state-population-narrow',
        action: 'Supply authoritative verification-event history.' }] } }
  const dom = renderSources([source])
  try {
    const text = dom.window.document.getElementById('sources').textContent.replace(/\s+/g, ' ')
    expect(text).toContain('Source-reported historical coverage complete')
    expect(text).toContain('Does not establish complete history for the full metric population.')
    expect(text).toContain('current-state-population-narrow')
    expect(text).not.toContain('Last known complete cutoff')
    expect(text).toContain('Proof proof.json')
  } finally { dom.window.close() }
})

it('[1151-SPEC-P2-OBSERVATION-PRECISION] qualifies date-only source proof captions', () => {
  const value = claim('2026-10-28', 'complete')
  const source = { id: 'date-only-proof', path: 'date-only.json', sha256: 'a'.repeat(64),
    envelope: { observedDate: '2026-10-28' }, coverage: {
      schema: 'qa-progress-calendar-coverage/v1', claims: [value], diagnostics: [],
    } }
  const dom = renderSources([source])
  try {
    const text = dom.window.document.getElementById('sources').textContent.replace(/\s+/g, ' ')
    expect(text).toContain('Does not establish complete history for the full metric population.')
    expect(text).not.toContain('Verified complete history for the full metric population.')
    expect(text).not.toContain('Last known complete cutoff')
  } finally { dom.window.close() }
})

it('[1151-SPEC-P2-CUTOFF-INSTANT] captions the latest actual cutoff instead of lexical text', () => {
  const earlier = { ...claim('2026-10-29T00:00:00.000Z', 'complete'),
    knowledgeCutoff: '2026-10-30T08:00:00+08:00' }
  const later = { ...claim('2026-10-29T01:00:00.000Z', 'complete'),
    knowledgeCutoff: '2026-10-29T23:00:00-02:00' }
  const source = { id: 'cutoff-order', path: 'cutoff.json', sha256: 'a'.repeat(64),
    envelope: { observedAt: later.observedAt }, coverage: {
      schema: 'qa-progress-calendar-coverage/v1', claims: [earlier, later], diagnostics: [],
    } }
  const dom = renderSources([source])
  try {
    const text = dom.window.document.getElementById('sources').textContent.replace(/\s+/g, ' ')
    expect(text).toContain(`Last known complete cutoff ${later.knowledgeCutoff}`)
    expect(text).not.toContain(`Last known complete cutoff ${earlier.knowledgeCutoff}`)
  } finally { dom.window.close() }
})

it('[AVM-1151-REVIEWFIX2-PRECISION] never trusts a microfraction-truncated source caption', () => {
  const microfraction = { ...claim('2026-10-28T00:00:00.0001Z', 'complete'),
    knowledgeCutoff: '2026-10-30T00:00:00.0002Z' }
  const source = { id: 'microfraction', path: 'microfraction.json', sha256: 'a'.repeat(64),
    envelope: { observedAt: microfraction.observedAt }, coverage: {
      schema: 'qa-progress-calendar-coverage/v1', claims: [microfraction], diagnostics: [],
    } }
  const dom = renderSources([source])
  try {
    const text = dom.window.document.getElementById('sources').textContent.replace(/\s+/g, ' ')
    expect(text).toContain('Does not establish complete history for the full metric population.')
    expect(text).not.toContain('Verified complete history for the full metric population.')
    expect(text).not.toContain('Last known complete cutoff')
    expect(text).toContain(microfraction.observedAt)
    expect(text).toContain(microfraction.knowledgeCutoff)
  } finally { dom.window.close() }
})
