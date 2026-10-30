import { it, expect } from 'vitest'
import { mkdtempSync, realpathSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { JSDOM } from 'jsdom'
import { runInContext } from 'node:vm'
import { admitApplicationRecords, applicationPaths, readCalendarEvidence } from '../../../lib/dashboard/record-store.mjs'
import { projectCalendar } from '../../../lib/dashboard/calendar/projection.mjs'
import { calendarRange } from '../../../lib/dashboard/calendar/dates.mjs'
import { createSyncExecutor } from '../../../lib/dashboard/sync/executor.mjs'
import { artifact, row } from './fixtures.mjs'
import { ledger, github, settled, providerRows, pull } from '../pr-measures/fixtures.mjs'
const asset=name=>readFileSync(new URL(`../../../lib/dashboard/assets/${name}`,import.meta.url),'utf8')
const dates=['2026-10-30','2026-10-31','2026-11-01']
async function fixture(run) {
  const root=realpathSync(mkdtempSync(join(tmpdir(),'day-contributors-'))),sourceRoot=join(root,'ledger'),dbPath=applicationPaths(root).dbPath
  await ledger(sourceRoot)
  await admitApplicationRecords({root,dbPath,sources:[artifact(root,'days',[
    row('start'),row('next-day',{at:'2026-10-30T16:00:00Z'}),row('untimed',{at:null}),
    row('end-excluded',{at:'2026-11-01T16:00:00Z'}),row('invalid-time',{at:'2026-10-30'})])]})
  const merged=number=>number===2?'2026-10-30T16:00:00Z':number===4?'2026-11-01T16:00:00Z':number===5?null:'2026-10-29T16:00:00Z'
  const searchPage=Object.assign(async()=>({total_count:5,items:providerRows().map(item=>({...item,pull_request:{merged_at:merged(item.number)}}))}),
    {pullDetail:async number=>({...pull(number),merged_at:merged(number)})})
  const executor=createSyncExecutor({root,appDbPath:dbPath,sync:{rtt:null,github:github(sourceRoot,[],{searchPage})}})
  const dom=new JSDOM(asset('index.html'),{runScripts:'outside-only',url:'http://127.0.0.1:8117'})
  try {
    executor.start({mutationId:'grouped-days',syncStart:dates[0],syncEnd:dates[2],sourceIds:['github-automation-prs']});await settled(executor)
    for(const name of ['render.js','script-outcomes/view.js','pr-measures/view.js'])runInContext(asset(name),dom.getInternalVMContext())
    await run({dom,evidence:readCalendarEvidence({dbPath})})
  } finally {executor.close();dom.window.close();rmSync(root,{recursive:true,force:true})}
}
it('renders every selected Script and PR day with only its authoritative contributors and separately inspectable untimed evidence',async()=>{
  await fixture(({dom,evidence})=>{
    const data=projectCalendar({...evidence,range:calendarRange(dates[0],dates[2])}),document=dom.window.document
    dom.window.qaScriptView.render(data.script,document,true);dom.window.qaPrView.render(data.pr,document,true)
    const scripts=[...document.querySelectorAll('#script-range [data-contributor-day]')]
    const prs=[...document.querySelectorAll('#pr-range [data-contributor-day]')]
    expect(scripts.map(group=>group.dataset.contributorDay)).toEqual(dates)
    expect(prs.map(group=>group.dataset.contributorDay)).toEqual(dates)
    expect(data.script.days.map(day=>day.recordIds)).toEqual([
      ['script:["synthetic-job","10","start"]'],['script:["synthetic-job","10","next-day"]'],[]])
    expect(scripts.map(group=>[...group.querySelectorAll('[data-record-id]')].map(button=>decodeURIComponent(button.dataset.recordId)))).toEqual(data.script.days.map(day=>day.recordIds))
    expect(scripts[0].textContent).toContain('start');expect(scripts[0].textContent).not.toContain('next-day')
    expect(scripts[1].textContent).toContain('next-day');expect(scripts[2].textContent).toContain('unknown')
    expect(prs.map(group=>[...group.querySelectorAll('[data-pr-number]')].map(item=>Number(item.dataset.prNumber)))).toEqual([[1,3],[2],[]])
    expect(data.pr.days.map(day=>day.confirmationCoverage)).toMatchObject([{k:2,n:2},{k:1,n:1},{k:0,n:0}])
    const outside=document.querySelector('#script-range [data-outside-totals]')
    expect(outside.textContent).toContain('untimed');expect(outside.textContent).toContain('INVALID_EVENT_TIME');expect(outside.textContent).toContain('\"index\":4')
    expect(document.querySelector('#pr-range [data-outside-totals]').textContent).toContain('#5')
    expect(document.querySelector('#pr-range [data-outside-totals]').textContent).toContain('#4')
    expect(scripts.some(group=>group.textContent.includes('untimed'))).toBe(false)
  })
})
it('keeps one-day overview contributors selectable without including the exact end boundary',async()=>{
  await fixture(({dom,evidence})=>{
    const data=projectCalendar({...evidence,range:calendarRange(dates[0],dates[0])}),document=dom.window.document
    dom.window.qaScriptView.render(data.script,document,true);dom.window.qaPrView.render(data.pr,document,true)
    expect(data.mode).toBe('single-day')
    expect(document.querySelectorAll('#script-range [data-contributor-day]')).toHaveLength(1)
    expect(document.querySelector('#script-range [data-contributor-day]').textContent).not.toContain('next-day')
    const button=document.querySelector('#script-range [data-contributor-day] button')
    button.focus();expect(document.activeElement).toBe(button)
    expect(document.querySelectorAll('#pr-range [data-contributor-day] [data-pr-number]')).toHaveLength(2)
  })
})
