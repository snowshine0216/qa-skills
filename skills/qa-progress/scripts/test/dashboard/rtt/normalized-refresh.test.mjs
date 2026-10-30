import { it, expect } from 'vitest'
import { rmSync } from 'node:fs'
import { fixture, eventId, site } from './fixtures/provider.mjs'
import { readRttSource } from '../../../lib/dashboard/rtt/evidence.mjs'
import { captureRtt } from '../../../lib/dashboard/rtt/capability.mjs'
import { calendarRange } from '../../../lib/dashboard/calendar/dates.mjs'
import { admitApplicationRecords, correctRetainedRecord, clearRetainedCorrection, readCalendarEvidence, readRetainedRecord } from '../../../lib/dashboard/record-store.mjs'
import { projectCalendar } from '../../../lib/dashboard/calendar/projection.mjs'
import { localSource } from '../sync/fixtures/local.mjs'

it.each([true, false])('normalized same-owner raw refresh preserves override and requires original binding=%s for timing', async bound => {
  const f = fixture(), range = calendarRange('2026-10-27','2026-10-27')
  try {
    const initial = await readRttSource({ root:f.root, rtt:f.rtt, captured:captureRtt(f.rtt), request:{window:range} })
    const source = { ...initial.receipt.source, type:'rtt-verification-evidence' }
    await admitApplicationRecords({root:f.root,dbPath:f.appDbPath,sources:[source]})
    correctRetainedRecord({dbPath:f.appDbPath,recordId:eventId('e2'),expectedRevision:1,mutationId:'normalized-owner',value:'ai-verify-pass',reason:'Preserve this exact owner'})
    const normalized=localSource(f,'normalized-raw',[{id:eventId('e2'),key:'OLD-1',stream:'rtt',kind:'verification',
      outcome:'ai-verify-blocked',eventTime:'2026-10-27T02:00:00.000Z',observedAt:'2026-10-30T00:00:00Z',
      metadata:{provider:site,issueId:'42'}}],{inputs:bound?[{path:source.path,sha256:source.sha256}]:[]})
    await admitApplicationRecords({root:f.root,dbPath:f.appDbPath,sources:[normalized]})
    const record=readRetainedRecord({dbPath:f.appDbPath,recordId:eventId('e2')})
    expect(record).toMatchObject({rawValue:'ai-verify-blocked',effectiveValue:'ai-verify-pass',conflict:{active:true}})
    const view=()=>projectCalendar({...readCalendarEvidence({dbPath:f.appDbPath}),range})
    expect(view().span.rtt.components.passed).toBe(bound?1:0)
    clearRetainedCorrection({dbPath:f.appDbPath,recordId:record.id,expectedRevision:record.revision,mutationId:'normalized-clear',reason:'Restore selected raw, not a new event'})
    expect(view().span.rtt.components.blocked).toBe(bound?1:0)
    expect(view().rtt.details.some(event=>event.gaps.some(gap=>gap.code==='verification-comment-edited'))).toBe(false)
  } finally {rmSync(f.root,{recursive:true,force:true})}
})
