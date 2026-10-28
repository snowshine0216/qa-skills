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

function rendered() {
  const dom = new JSDOM('<main><div id="mode-heading"></div><div id="overview"></div><div id="trends"></div><div id="daily-groups"></div><div id="untimed"></div><div id="sources"></div></main>',
    { runScripts: 'outside-only' })
  runInContext(asset('calendar-view.js'), dom.getInternalVMContext())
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
  const rtt = { status: 'partial', reason: 'CURRENT_COVERAGE_PARTIAL', retainedCount: 0,
    numerator: 0, denominator: 0, rate: null, components: { passed: 0, failed: 0, blocked: 0 },
    recordIds: [], exclusions: [], coverage: { status: 'partial',
      reason: 'CURRENT_COVERAGE_PARTIAL', lastComplete: '2026-10-28T00:00:00.000Z', proof: [] } }
  dom.window.qaCalendarView.render({ mode: 'single-day', areas: [{ id: 'rtt', name: 'RTT',
    status: 'supported', unit: 'retained verification records' }], span: { rtt },
  days: [{ date: '2026-10-27', rtt }], untimed: [], sources: [source, missingClock] },
  { areas: ['rtt'], metrics: [] }, dom.window.document)
  return dom
}

it('renders source freshness, last-complete cutoff, diagnostic action, and bounded evidence links', () => {
  const dom = rendered()
  try {
    const text = dom.window.document.getElementById('sources').textContent.replace(/\s+/g, ' ')
    expect(text).toContain('Observed at 2026-10-29T00:00:00.000Z')
    expect(text).toContain('Historical coverage partial')
    expect(text).toContain('Knowledge cutoff 2026-10-29T00:00:00.000Z')
    expect(text).toContain('Last known complete cutoff 2026-10-28T00:00:00.000Z')
    expect(text).toContain('age at latest observation 1 day')
    expect(text).toContain('Supply authoritative event history; retain unknown totals.')
    expect(text).toContain('Observed date 2026-10-26 (date precision)')
    expect([...dom.window.document.querySelectorAll('#sources a')].map(link => link.getAttribute('href')))
      .toEqual(['/api/evidence?id=stale-fixture',
        '/api/evidence?id=stale-fixture&input=0',
        '/api/download?id=stale-fixture&artifact=0',
        '/api/evidence?id=date-only'])
  } finally { dom.window.close() }
})
