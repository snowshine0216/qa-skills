// @vitest-environment jsdom
// Schedules left the dashboard (SPEC-verify-areview-cost §4.6, D4): the page has no Schedule panel,
// links no schedule styles, and the Automation review tab never asks for /api/schedule. The page
// renders for real; fetch (the network boundary) is the only stub.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { apiResponse } from '../../lib/ui/api.mjs'
import { loadFunctionExtras } from '../../../ui/js/api.js'
import { LABELS, SECTIONS } from '../../../ui/js/render/fnConfig.js'
import { functionPanel } from '../../../ui/js/render/fnPanel.js'

const read = (path) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8')
const fn = apiResponse('/api/functions', new URLSearchParams(), { rows: [], receipts: [] }, '2026-11-22').body.functions.find((f) => f.id === 'automation-review')

describe('no Schedule panel (D4)', () => {
  afterEach(() => { document.documentElement.innerHTML = ''; vi.unstubAllGlobals() })

  it('index.html has no schedule stylesheet and no schedule controls', () => {
    document.documentElement.innerHTML = read('../../../ui/index.html')
    expect(document.querySelector('link[href*="schedule"]')).toBeNull()
    expect(document.querySelector('#h-schedule, [data-schedule-save], [data-schedule-profile]')).toBeNull()
  })

  it('the Automation review tab renders no Schedule panel, even if a schedule extra is passed', () => {
    const schedule = { readOnly: false, rows: [{ profile: 'afternoon', timeZone: 'Asia/Shanghai', settings: { enabled: true, days: ['mon'], at: '13:30' }, trigger: 'grok-bot', lastFire: null, scheduledShPresent: false, nextSlot: null, lastLines: [] }] }
    document.body.innerHTML = functionPanel(fn, { schedule })
    expect(document.querySelector('#h-schedule, [data-schedule-save]')).toBeNull()
  })

  it('the tab has no areview.on-schedule tile, in the API body or the page config', () => {
    expect(fn.metrics.map((r) => r.metricId)).not.toContain('areview.on-schedule')
    expect(SECTIONS['automation-review'].flatMap((s) => s.ids)).not.toContain('areview.on-schedule')
    expect(LABELS).not.toHaveProperty(['areview.on-schedule'])
  })

  it('loading the Automation review tab never requests /api/schedule', async () => {
    const asked = []
    vi.stubGlobal('fetch', async (path) => { asked.push(path); return new Response('[]', { status: 200 }) })
    const extras = await loadFunctionExtras('automation-review', {})
    expect(asked.some((p) => p.startsWith('/api/schedule'))).toBe(false)
    expect(extras).not.toHaveProperty('schedule')
  })
})
