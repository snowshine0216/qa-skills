import {expect,test} from 'vitest'
import {readFileSync} from 'node:fs'
import {JSDOM} from 'jsdom'
const assets=new URL('../../../lib/dashboard/assets/',import.meta.url)
test('quality UI renders server candidate arithmetic, distinct issue units and immutable clocks with a typed verdict editor',()=>{
 const dom=new JSDOM('<section id="quality-range"></section><section id="attribution-range"></section><select id="correction-value"></select><div id="script-fields"></div><div id="candidate-fields"><textarea id="candidate-verdict-reason"></textarea></div>',{runScripts:'outside-only'})
 try {
  for(const path of ['render.js','quality/view.js','quality/controls.js'])dom.window.eval(readFileSync(new URL(path,assets),'utf8'))
  const summary={display:'75.0%',k:3,n:4,awaiting:2,invalid:0,status:'partial',interval:{display:'30.1–95.4%'},rows:[],exclusions:[]}
  dom.window.qaQualityView.render({span:summary,qualified:[],untimed:[]},{span:{total:1,discovered:1,filed:0,assisted:0,fixConfirmation:0,escaped:1,status:'partial',knowledgeCutoff:'2026-10-28T00:00:00Z',rows:[],conflicts:[{code:'M12_M13_LABEL_CONFLICT'}],gaps:[],missCheck:{eligible:1,answered:1,pending:[]}}},dom.window.document,true,true)
  expect(dom.window.document.body.textContent).toContain('75.0%')
  expect(dom.window.document.body.textContent).toContain('3 / 4 adjudicated candidates')
  expect(dom.window.document.body.textContent).toContain('2 awaiting')
  expect(dom.window.document.body.textContent).toContain('distinct issue')
  expect(dom.window.document.body.textContent).toContain('M12_M13_LABEL_CONFLICT')
  const record={kind:'feature-candidate',effectiveValue:{verdict:'false-alarm',reason:'env: synthetic'}}
  expect(dom.window.qaQualityControls.render(dom.window.document,record,record.effectiveValue)).toBe(true)
  expect(dom.window.qaQualityControls.read(dom.window.document,record)).toEqual(record.effectiveValue)
  expect([...dom.window.document.querySelectorAll('#correction-value option')].map(o=>o.value)).toEqual(['','real','duplicate','false-alarm','needs-info'])
 } finally {dom.window.close()}
})
