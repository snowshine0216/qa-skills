// Synthetic disk artifacts, real production Sync/SQLite/server, mocked GET transport only.
import { mkdirSync, readFileSync, writeFileSync, appendFileSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { NODE_TIMEOUT_MS } from '../../../../../../test-support/childTimeouts.mjs'
import { startServer } from '../../../lib/dashboard/server.mjs'
import { applicationPaths, readCalendarEvidence } from '../../../lib/dashboard/record-store.mjs'
import { artifact, row, proof } from '../script-outcomes/fixtures.mjs'
import { ledger, ledgerBytes, github, providerRows, pull } from '../pr-measures/fixtures.mjs'
import { liveSearchPage } from '../../../lib/sources/github-adapters.mjs'
const root=resolve(process.argv[2]),sourceRoot=join(root,'source-ledger')
mkdirSync(root,{recursive:true})
async function setup() {
  const supplied=artifact(root,'synthetic-repair1-days',[
    row('TC-fixed',{outcome:'fixed',rerunEvidence:proof(root)}),row('TC-product',{class:'product'}),
    row('TC-next-day',{at:'2026-10-30T16:00:00Z'}),row('TC-untimed',{at:null}),
    row('TC-quarantine',{at:'2026-10-30'}),row('TC-end',{at:'2026-11-01T16:00:00Z'})])
  const manifest=join(root,'operator-manifest.json')
  writeFileSync(manifest,JSON.stringify({schema:'qa-progress-dashboard-intake/v1',sources:[supplied]}))
  const result=spawnSync(process.execPath,['skills/qa-progress/scripts/dashboard.mjs','register','--root',root,'--manifest',manifest],{cwd:process.cwd(),encoding:'utf8',timeout:NODE_TIMEOUT_MS})
  writeFileSync(join(root,'registration-process.json'),JSON.stringify({status:result.status,stdout:result.stdout,stderr:result.stderr},null,2))
  if(result.status!==0)throw new Error('REGISTRATION_FAILED')
  await ledger(sourceRoot)
  writeFileSync(join(root,'phase.json'),JSON.stringify({phase:1}))
  writeFileSync(join(root,'immutable-inputs.json'),JSON.stringify({designation:'SYNTHETIC consumer demonstration; no actual job or automatic producer claimed',supplied,ledgerBefore:ledgerBytes(sourceRoot)},null,2))
}
if(process.argv[3]==='setup')await setup()
const merged=number=>number===2?'2026-10-30T16:00:00Z':number===6?null:number===7?'2026-11-01T16:00:00Z':'2026-10-29T16:00:00Z'
const context=github(sourceRoot,[],{searchPage:liveSearchPage(args=>{
  const {phase}=JSON.parse(readFileSync(join(root,'phase.json'),'utf8'))
  appendFileSync(join(root,'provider-requests.jsonl'),JSON.stringify({phase,args})+'\n')
  if(args.includes('search/issues'))return JSON.stringify({total_count:7,items:[...providerRows(),{...providerRows()[0],number:6},{...providerRows()[0],number:7}].map(item=>({...item,
    title:item.number===1 && phase>=3?'Changed successfully read PR facts':`Synthetic PR ${item.number}`,
    updated_at:item.number===1?`2026-10-30T0${phase+4}:00:00Z`:item.updated_at,pull_request:{merged_at:merged(item.number)}}))})
  const number=Number(args.at(-1).split('/').at(-1))
  if(number===1 && [2,4].includes(phase))throw Object.assign(new Error('synthetic provider unavailable'),{stderr:'HTTP 503'})
  return JSON.stringify({...pull(number),merged_at:merged(number)})
})})
const appDbPath=applicationPaths(root).dbPath
const running=await startServer({root,dbPath:join(root,'review.sqlite'),appDbPath,port:0,sync:{rtt:null,github:context}})
running.server.on('request',req=>appendFileSync(join(root,'http-requests.jsonl'),JSON.stringify({method:req.method,url:req.url})+'\n'))
const launch={pid:process.pid,url:running.url,root,sourceRoot,synthetic:true,recordsAtLaunch:readCalendarEvidence({dbPath:appDbPath}).records.length}
writeFileSync(join(root,`server-launch-${process.pid}.json`),JSON.stringify(launch,null,2))
console.log(JSON.stringify(launch))
function close() {
  running.server.close(()=>{
    writeFileSync(join(root,`durable-close-${process.pid}.json`),JSON.stringify({evidence:readCalendarEvidence({dbPath:appDbPath}),ledgerUnchanged:JSON.stringify(ledgerBytes(sourceRoot))===JSON.stringify(JSON.parse(readFileSync(join(root,'immutable-inputs.json'),'utf8')).ledgerBefore)},null,2))
    process.exit(0)
  })
}
process.on('SIGTERM',close);process.on('SIGINT',close)
