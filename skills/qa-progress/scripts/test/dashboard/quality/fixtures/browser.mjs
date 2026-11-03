import {mkdirSync,existsSync,writeFileSync,readFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {writeRun} from '../../../../../../../lib/qa-plans/run-reader/tests/fixtures.mjs'
import {writeCandidate} from '../../../../../../qa-test-run/scripts/lib/candidates/write.mjs'
import {createEvidenceStore} from '../../../../../../../lib/q4-workflow/evidence/store.mjs'
import {projectAiLabel} from '../../../../lib/inventory/ai-label.mjs'
import {factsDigestOf} from '../../../../lib/ai-labels/sources.mjs'
import {definitionsFor} from '../../../../lib/sources/definitions.mjs'
import {packageRequest} from '../../../../lib/sources/adapters.mjs'
import {startServer} from '../../../../lib/dashboard/server.mjs'
const root=resolve(process.argv[2]),plansRoot=join(root,'native-plans'),sourceRoot=join(root,'native-ledger')
const repair=process.argv[3]==='repair1'
const scenario=()=>existsSync(join(root,'scenario.json'))?JSON.parse(readFileSync(join(root,'scenario.json'),'utf8')):{}
const definitions=definitionsFor([{sourceId:'ai-labels'},{sourceId:'ai-label-candidates'}])
const issues=(repair?[1]:[1,2,3,4]).map(n=>({id:String(n),key:`BCIN-${n}`,fields:{created:'2026-10-27T00:00:00.123+0800',labels:n===1?(repair?['ai-discovered']:['ai-discovered','ai-escaped']):[],issuetype:{name:repair?'Story':'Defect'},project:{key:'BCIN'},reporter:{accountId:repair?'other':'5c6689ca27daf22edc5dc5be'}}}))
if(!existsSync(join(root,'initialized.json'))){
 mkdirSync(root,{recursive:true});mkdirSync(sourceRoot)
 const runDir=join(plansRoot,'BCIN-1/runs/run-a');writeRun(plansRoot,{start:'2026-10-27 14:05',candidates:[]})
 mkdirSync(join(runDir,'findings/issues'),{recursive:true})
 for(const [i,verdict] of (repair?['false-alarm']:['real','real','duplicate','false-alarm','','needs-info']).entries()){
  writeFileSync(join(runDir,`findings/issues/I-${i+1}.md`),`# I-${i+1}: Synthetic acceptance fixture\n- Kind: product (confirmed)\n- Seen: 3 of 3\n`)
  await writeCandidate({root:plansRoot,runDir,id:`DC-${i+1}`,finding:`[I-${i+1}](findings/issues/I-${i+1}.md)`,changes:{verdict,reason:verdict==='false-alarm'?'env: synthetic fixture':'',jira:i===0?'BCIN-1':''}},{clock:()=>`2026-10-27T01:00:0${i}Z`})
 }
 const store=createEvidenceStore({fixtureRoot:sourceRoot}),ids=[]
 for(const raw of repair?[]:issues){
  const id=`qp-browser-d-${raw.id}`;ids.push(id)
  await store.append({expectedRevision:null,id,kind:'qa-progress-ai-label-confirmation',sourceKey:`browser-${id}`,actor:'QA Progress Reporter',recordedAt:'2026-10-27T03:00:00Z',payload:{schema:'qa-progress/v1',type:'ai-label-confirmation',issueKey:raw.key,reviewer:'owner',sourceRef:'synthetic browser owner answer',labels:['discovered'],factsDigest:factsDigestOf({...projectAiLabel(raw,definitions[raw.id==='1'?0:1]),presence:'listed'}),labelWrite:{labels:['ai-discovered']}}})
 }
 for(const [family,entries] of [['ai-label-confirmations',ids],['ai-close-confirmations',[]]])await store.append({expectedRevision:null,id:`qp-index-${family}`,kind:'qa-progress-index',sourceKey:`browser-${family}`,actor:'QA Progress Reporter',recordedAt:'2026-10-27T03:00:00Z',payload:{entries}})
 writeFileSync(join(root,'initialized.json'),JSON.stringify({synthetic:true,meaning:'Installed producer/native ledger/Jira package replay acceptance; no production census.'}))
}
const pkg=()=>({schema:'qa-progress-source-package/v1',search:definitions.map((d,i)=>({jql:d.query,pages:[{token:null,response:{issues:scenario().departure?[]:issues.filter(row=>i?row.id!=='1':row.id==='1')}}]}))})
const running=await startServer({root,appDbPath:join(root,'metrics.sqlite'),dbPath:join(root,'review.sqlite'),port:0,
 calendarClock:()=>scenario().observedAt??'2026-10-30T00:00:00Z',sync:{feature:{root:plansRoot},rtt:null,github:null,rca:null,attribution:{sourceRoot,approvedReviewer:'owner',readerId:'synthetic-browser-native/v1',request:(...args)=>packageRequest(pkg())(...args)},clock:()=>scenario().observedAt??'2026-10-30T00:00:00Z'}})
writeFileSync(join(root,'server.json'),JSON.stringify({url:running.url,PID:process.pid,root,synthetic:true}))
console.log(JSON.stringify({url:running.url,PID:process.pid,root,synthetic:true}))
process.on('SIGTERM',()=>running.server.close(()=>process.exit(0)))
process.on('SIGINT',()=>running.server.close(()=>process.exit(0)))
