import { it, expect } from 'vitest'
import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { admitApplicationRecords, applicationPaths, readCalendarEvidence, readRetainedRecord, correctRetainedRecord, clearRetainedCorrection } from '../../../lib/dashboard/record-store.mjs'
import { projectCalendar } from '../../../lib/dashboard/calendar/projection.mjs'
import { calendarRange } from '../../../lib/dashboard/calendar/dates.mjs'
import { artifact, row, proof } from './fixtures.mjs'
const id = 'script:["synthetic-job","10","TC-1"]'
it('retains structured corrections, honest fixed proof, source conflicts, CAS, replay, reopen and clear', async () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'script-durable-'))), dbPath = applicationPaths(root).dbPath
  try {
    await admitApplicationRecords({ root, dbPath, sources: [artifact(root)] })
    expect(readRetainedRecord({ dbPath, recordId: id })).toMatchObject({ rawValue: { outcome: 'not-fixed', class: 'script' }, eligibility: { state: 'included' } })
    const command = { dbPath, recordId: id, expectedRevision: 1, mutationId: 'script-save', value: { outcome: 'fixed', class: 'script', reason: 'owner-declined', note: 'Owner claim' }, reason: 'Review supplied result' }
    const saved = correctRetainedRecord(command)
    expect(saved).toMatchObject({ revision: 2, effectiveValue: command.value, script: { verifiedFixed: false } })
    expect(correctRetainedRecord(command)).toEqual(saved)
    expect(() => correctRetainedRecord({ ...command, mutationId: 'stale' })).toThrow('STALE_REVISION')
    await admitApplicationRecords({ root, dbPath, sources: [artifact(root, 'new', [row('TC-1', { outcome: 'blocked' })], { observedAt: '2026-10-30T05:00:00Z' })] })
    const changed = readRetainedRecord({ dbPath, recordId: id })
    expect(changed).toMatchObject({ revision: 3, rawValue: { outcome: 'blocked' }, effectiveValue: command.value, conflict: { active: true } })
    const replay = correctRetainedRecord(command)
    expect(replay).toEqual(saved)
    const cleared = clearRetainedCorrection({ dbPath, recordId: id, expectedRevision: 3, mutationId: 'clear', reason: 'Restore original' })
    expect(cleared).toMatchObject({ revision: 4, effectiveValue: { outcome: 'blocked' }, conflict: { active: false } })
    expect(readRetainedRecord({ dbPath, recordId: id })).toEqual(cleared)
  } finally { rmSync(root, { recursive: true, force: true }) }
})
it('projects every selected day with proof-qualified counts and separate automatic producer gap', async () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'script-calendar-'))), dbPath = applicationPaths(root).dbPath
  try {
    await admitApplicationRecords({ root, dbPath, sources: [artifact(root, 'all', [row('TC-fixed', { outcome: 'fixed', rerunEvidence: proof(root) }), row('claim', { outcome: 'fixed' }), row('product', { class: 'product' }), row('flaky', { class: 'flaky', outcome: 'blocked' }), row('untimed', { at: null }), row('end', { at: '2026-11-01T16:00:00Z' })])] })
    const calendar = projectCalendar({ ...readCalendarEvidence({ dbPath }), range: calendarRange('2026-10-30', '2026-11-01') })
    expect(calendar.script.span.components).toEqual({ verifiedFixed: 1, notFixed: 1, blocked: 1, unsupportedFixed: 1 })
    expect(calendar.script.days).toHaveLength(3)
    expect(calendar.script.days[1].components).toEqual({ verifiedFixed: 0, notFixed: 0, blocked: 0, unsupportedFixed: 0 })
    expect(calendar.script.untimed).toHaveLength(1)
    expect(calendar.script.producer.status).toBe('unavailable')
    expect(calendar.script.span).not.toHaveProperty('rate')
    expect(calendar.script.details.find(item => item.tc === 'TC-fixed')).toMatchObject({ synthetic: true, proof: { state: 'qualified' } })
  } finally { rmSync(root, { recursive: true, force: true }) }
})
it('does not interpret a legacy opaque RTT identity prefix as its correction domain',async()=>{
 const root=realpathSync(mkdtempSync(join(tmpdir(),'opaque-domain-'))),dbPath=applicationPaths(root).dbPath
 try{
  const {writeFileSync}=await import('node:fs'),{sha256}=await import('../../../lib/dashboard/source.mjs')
  const bytes=JSON.stringify({schema:'qa-progress-review-items/v1',sourceRef:'synthetic',observedAt:'2026-10-30T04:00:00Z',items:[{id:'script:legacy-rtt',key:'SYN-1',stream:'rtt',kind:'verification',outcome:'ai-verify-failed',eventTime:'2026-10-30T01:00:00Z',metadata:{issueId:'1'}}]})
  writeFileSync(join(root,'legacy.json'),bytes)
  await admitApplicationRecords({root,dbPath,sources:[{id:'legacy',type:'item-snapshot',path:'legacy.json',sha256:sha256(bytes)}]})
  expect(correctRetainedRecord({dbPath,recordId:'script:legacy-rtt',expectedRevision:1,mutationId:'opaque',value:'ai-verify-pass',reason:'Legacy identity is opaque'}).effectiveValue).toBe('ai-verify-pass')
 }finally{rmSync(root,{recursive:true,force:true})}
})
