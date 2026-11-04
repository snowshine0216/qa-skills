import { expect, it } from 'vitest'
import { rmSync } from 'node:fs'
import { readRttSource } from '../../../lib/dashboard/rtt/evidence.mjs'
import { captureRtt } from '../../../lib/dashboard/rtt/capability.mjs'
import { calendarRange } from '../../../lib/dashboard/calendar/dates.mjs'
import { fixture } from './fixtures/provider.mjs'

const request = { window: calendarRange('2026-10-26', '2026-10-27') }
const stepping = step => { let at = 0; return () => { at += step; return at } }
const read = (f, now) => readRttSource({ root: f.root, captured: captureRtt(f.rtt), request, rtt: f.rtt,
  clock: () => '2026-11-04T01:00:00Z', now })

it('puts the per-request timing log in the receipt while the sealed source identity ignores timing', async () => {
  const f = fixture()
  try {
    const fast = await read(f, stepping(1))
    const slow = await read(f, stepping(900))
    expect(slow.source).toEqual(fast.source)
    expect(fast.receipt.requestLog.length).toBeGreaterThan(0)
    expect(slow.receipt.requestLog[0]).toMatchObject({ index: 0, method: 'POST', ok: true, durationMs: 900 })
    expect(slow.receipt.requestSummary).toMatchObject({ count: slow.receipt.requestLog.length, failed: 0, slowestMs: 900 })
  } finally { rmSync(f.root, { recursive: true, force: true }) }
})
