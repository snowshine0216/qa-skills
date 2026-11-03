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

test('qualified owner cohort exposes every raw branch and historical attribution departure with impact/provenance',()=>{
 const dom=new JSDOM('<section id="quality-range"></section><section id="attribution-range"></section>',{runScripts:'outside-only'})
 try {
  for(const path of ['render.js','quality/view.js'])dom.window.eval(readFileSync(new URL(path,assets),'utf8'))
  const candidate={id:'DC-1',run:'BCIN-1/run-a',recordId:'candidate',value:{verdict:'real'},qualification:'CANDIDATE_OBSERVATION_AMBIGUOUS',sourceReferences:[{rawValue:{verdict:'false-alarm'},reportHash:'first-report'},{rawValue:{verdict:'needs-info'},reportHash:'second-report'}]}
  const membership={state:'gone',previous:[{path:'earlier-native',observedAt:'2026-10-27T02:00:00Z'}],current:[{path:'later-native',observedAt:'2026-10-28T02:00:00Z'}]}
  dom.window.qaQualityView.render({span:{k:1,n:1,rows:[candidate]},qualified:[]},{span:{total:1,status:'partial',rows:[{key:'BCIN-1',currentMembership:membership}],gaps:[{key:'BCIN-1',code:'ATTRIBUTION_CURRENT_MEMBERSHIP_GONE',impact:{total:1,discovered:1},membership}]}},dom.window.document,true,true)
  const text=dom.window.document.body.textContent
  for(const expected of ['CANDIDATE_OBSERVATION_AMBIGUOUS','false-alarm','needs-info','first-report','second-report','Historical contribution retained','Current membership gone','earlier-native','later-native','Affected counts','Membership source observations'])expect(text).toContain(expected)
 }finally{dom.window.close()}
})

test('partial historical reads never acquire complete-query departure wording',()=>{
 const dom=new JSDOM('<section id="quality-range"></section><section id="attribution-range"></section>',{runScripts:'outside-only'})
 try{
  for(const path of ['render.js','quality/view.js'])dom.window.eval(readFileSync(new URL(path,assets),'utf8'))
  const currentMembership={state:'unknown',history:[{id:'partial',path:'partial-native',observedAt:'2026-10-28T00:00:00Z',listed:false}]}
  dom.window.qaQualityView.render(null,{span:{total:1,status:'partial',rows:[{key:'BCIN-1',currentMembership}]}},dom.window.document,false,true)
  const text=dom.window.document.body.textContent
  expect(text).toContain('Current membership unknown')
  expect(text).toContain('not listed in this captured read')
  expect(text).not.toContain('complete query')
 }finally{dom.window.close()}
})

test('unjoined owner answer and tied rejected history expose escaped source and revision provenance without a numeric impact guess',()=>{
 const dom=new JSDOM('<section id="attribution-range"></section>',{runScripts:'outside-only'})
 try{
  for(const path of ['render.js','quality/view.js'])dom.window.eval(readFileSync(new URL(path,assets),'utf8'))
  const hostile='<img src=x onerror=alert(1)>',source={id:'capture-id',path:'capture-path',sha256:'capture-hash'}
  const answer={revisionId:'answer-revision',recordedAt:'2026-10-27T03:00:00Z',snapshot:{sourceRef:hostile,aiClose:true},capture:source}
  dom.window.qaQualityView.render(null,{span:{total:0,status:'unknown',unjoinedAnswers:[{key:hostile,code:'ATTRIBUTION_UNJOINED_ANSWER',contribution:'unproven-positive',answers:[answer]}],
   coverage:{status:'partial',scopes:[{scope:'reader-scope',sources:[source]}],gaps:[{key:'qp-wrong-owner',code:'ATTRIBUTION_ANSWER_UNPROVEN',answer,sources:[source]}]}}},dom.window.document,false,true)
  const text=dom.window.document.body.textContent
  for(const expected of [hostile,'answer-revision','capture-hash','reader-scope','unproven-positive'])expect(text).toContain(expected)
  expect(dom.window.document.querySelector('img')).toBeNull()
  expect(dom.window.document.querySelector('a[href="/api/evidence?id=capture-id"]')).not.toBeNull()
 }finally{dom.window.close()}
})
