import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { CALENDAR_POLICY_CAPTION } from '../../lib/projection/health.mjs'
import { renderHealth } from '../../../static/render-health.mjs'
import { renderShell } from '../../../static/render-shell.mjs'

const STATIC_ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../../static')
const lineCount = (name) => readFileSync(join(STATIC_ROOT, name), 'utf8').split('\n').length

const health = {
  snapshotId: 'snap-fixture',
  reviewRevision: 3,
  refreshStatus: 'complete',
  lastSuccessfulRefreshAt: '2026-09-07T12:00:00.000Z',
  calendarPolicyCaption: CALENDAR_POLICY_CAPTION,
  sourceFailures: [{ source: 'jira', status: 'failed', reason: 'timeout' }],
}

const decisions = {
  rca: {
    proposed: { count: 2, denominator: 10 },
    human_accepted: { count: 4, denominator: 10 },
    auto_accepted: { count: 1, denominator: 10 },
    conflicted: { count: 1, denominator: 10 },
  },
}

describe('renderHealth', () => {
  it('renders snapshot identity, failures, and the calendar policy-change sentence', () => {
    const html = renderHealth(health, decisions)
    expect(html).toMatch(/data-health/)
    expect(html).toMatch(/snap-fixture/)
    expect(html).toMatch(/>3</)
    expect(html).toMatch(/complete/)
    expect(html).toMatch(/2026-09-07T12:00:00.000Z/)
    expect(html).toMatch(/jira/)
    expect(html).toMatch(/timeout/)
    expect(html).toContain(CALENDAR_POLICY_CAPTION)
    expect(html).toMatch(/policy change/)
    expect(html).toMatch(/proposed/)
    expect(html).toMatch(/conflicted/)
  })

  it('shows unknown and none instead of invented zeros when fields are missing', () => {
    const html = renderHealth({
      snapshotId: null,
      reviewRevision: 0,
      refreshStatus: null,
      lastSuccessfulRefreshAt: null,
      calendarPolicyCaption: CALENDAR_POLICY_CAPTION,
      sourceFailures: [],
    })
    expect(html).toMatch(/unknown/)
    expect(html).toMatch(/>none</)
    expect(html).not.toMatch(/data-snapshot-id[^>]*>0</)
    expect(html).not.toMatch(/data-last-refresh[^>]*>0</)
  })

  it('places health in the header after the strip, not as a main h2 before Delivery', () => {
    const html = renderShell({
      strip: '<section data-strip></section>',
      health: renderHealth(health),
      split: 'escalated',
      ranks: '<section data-rank="deliverySurface"><h2>Delivery surface ranking</h2></section>',
      releases: '',
      rca: '',
      drawer: '',
    })
    const header = html.match(/<header[\s\S]*?<\/header>/)?.[0] ?? ''
    const main = html.match(/<main[\s\S]*?<\/main>/)?.[0] ?? ''
    expect(header.indexOf('data-strip')).toBeGreaterThan(-1)
    expect(header.indexOf('data-health')).toBeGreaterThan(header.indexOf('data-strip'))
    expect(main).not.toMatch(/data-health/)
    expect(main.indexOf('Delivery surface')).toBeGreaterThan(-1)
  })
})

describe('manager module size', () => {
  it('keeps app.js and new quantitative modules under 200 lines', () => {
    const files = [
      'app.js',
      'manager-events.mjs',
      'render-health.mjs',
      'render-metrics.mjs',
      'render-feature-details.mjs',
      'render-findings.mjs',
      'render-members.mjs',
      'render-prevention.mjs',
      'metrics.css',
      'prevention.css',
    ]
    for (const file of files) {
      expect(lineCount(file), file).toBeLessThanOrEqual(200)
    }
  })
})
