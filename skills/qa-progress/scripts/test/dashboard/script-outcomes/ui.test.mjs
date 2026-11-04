import { it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'
import { runInContext } from 'node:vm'
const asset = name => readFileSync(new URL(`../../../lib/dashboard/assets/${name}`, import.meta.url),'utf8')
it('composes separate Script and confirmed PR controls and typed Script edits without browser persistence', () => {
  const dom = new JSDOM(asset('index.html'),{runScripts:'outside-only',url:'http://127.0.0.1:8117'})
  try {
    const document=dom.window.document
    expect(document.querySelector('[name="metric"][value="script-outcomes"]')).not.toBeNull()
    expect(document.querySelector('[name="metric"][value="pr-measures"]')).not.toBeNull()
    expect(document.querySelector('#script-range')).not.toBeNull()
    expect(document.querySelector('#pr-range')).not.toBeNull()
    for (const name of ['render.js','script-outcomes/controls.js']) runInContext(asset(name),dom.getInternalVMContext())
    const record={kind:'job-outcome',effectiveValue:{outcome:'not-fixed',class:'product',reason:'needs-product-fix',note:'original'}}
    dom.window.qaScriptControls.render(document,record,record.effectiveValue)
    document.getElementById('script-note').value='owner note'
    expect(dom.window.qaScriptControls.read(document,record)).toEqual({outcome:'not-fixed',class:'product',reason:'needs-product-fix',note:'owner note'})
    expect(dom.window.qaScriptControls.equal(record.effectiveValue,{note:'original',reason:'needs-product-fix',class:'product',outcome:'not-fixed'})).toBe(true)
  } finally {dom.window.close()}
})
it('hides Script cards independently while keeping separate PR measures visible',async()=>{
 const {projectCalendar}=await import('../../../lib/dashboard/calendar/projection.mjs')
 const {calendarRange}=await import('../../../lib/dashboard/calendar/dates.mjs')
 const dom=new JSDOM(asset('index.html'),{runScripts:'outside-only',url:'http://127.0.0.1:8117'})
 try{
  for(const name of ['render.js','script-outcomes/view.js','pr-measures/view.js','calendar-json-display.js','calendar-sources.js','layout/trend-chart.js', 'layout/kpi.js', 'layout/evidence-table.js', 'calendar-view.js'])runInContext(asset(name),dom.getInternalVMContext())
  dom.window.qaCalendarView.render(projectCalendar({records:[],sources:[],range:calendarRange('2026-10-30','2026-10-30')}),{areas:['script-fix'],metrics:['pr-measures']},dom.window.document)
  expect(dom.window.document.querySelector('#overview [data-area-card="script-fix"]')).toBeNull()
  expect(dom.window.document.getElementById('script-range').hidden).toBe(true)
  expect(dom.window.document.getElementById('pr-range').hidden).toBe(false)
 }finally{dom.window.close()}
})
it('keeps correction controls physically hidden for empty or read-only PR selections',()=>{
 const dom=new JSDOM(asset('index.html'),{url:'http://127.0.0.1:8117'})
 try{
  const style=dom.window.document.createElement('style');style.textContent=asset('dashboard.css');dom.window.document.head.append(style)
  expect(dom.window.getComputedStyle(dom.window.document.getElementById('correction-form')).display).toBe('none')
 }finally{dom.window.close()}
})
