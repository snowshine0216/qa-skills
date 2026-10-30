import { NODE_TIMEOUT_MS } from '../../../../../../test-support/childTimeouts.mjs'
// Explicit synthetic disk inputs; only filesystem, SQLite paths and provider transport are injected.
import { mkdirSync, readFileSync, writeFileSync, renameSync, appendFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { startServer } from '../../../lib/dashboard/server.mjs'
import { applicationPaths, readCalendarEvidence } from '../../../lib/dashboard/record-store.mjs'
import { artifact, row, proof } from '../script-outcomes/fixtures.mjs'
import { ledger, github, ledgerBytes } from '../pr-measures/fixtures.mjs'
const root=resolve(process.argv[2]), setup=process.argv[3]==='setup'
const sourceRoot=join(root,'source-ledger'), launchPath=join(root,'server-launch.json')
mkdirSync(root,{recursive:true})
if(setup){
 const first=artifact(root,'synthetic-job-outcomes',[
  row('TC-fixed',{outcome:'fixed',rerunEvidence:proof(root)}),row('TC-product',{class:'product',reason:'needs-product-fix'}),
  row('TC-flaky',{class:'flaky',outcome:'blocked',reason:'flaky-after-fix'}),row('TC-claim',{outcome:'fixed'}),row('TC-untimed',{at:null})])
 const second=artifact(root,'synthetic-retry',[row('TC-retry',{at:'2026-10-31T01:00:00Z'})],{job:'synthetic-other',build:11})
 const manifest=join(root,'operator-manifest.json')
 writeFileSync(manifest,JSON.stringify({schema:'qa-progress-dashboard-intake/v1',sources:[first,second]}))
 const registration=spawnSync(process.execPath,['skills/qa-progress/scripts/dashboard.mjs','register','--root',root,'--manifest',manifest],{cwd:process.cwd(),encoding:'utf8',timeout:NODE_TIMEOUT_MS})
 writeFileSync(join(root,'registration-process.json'),JSON.stringify({status:registration.status,stdout:registration.stdout,stderr:registration.stderr},null,2))
 if(registration.status!==0)throw new Error('REGISTRATION_FAILED')
 await ledger(sourceRoot)
 renameSync(join(root,second.path),join(root,second.path+'.retained-original'))
 writeFileSync(join(root,'immutable-inputs.json'),JSON.stringify({synthetic:true,scope:'Consumer demonstration only; no real job or automatic capture claimed',sources:[first,second],ledgerBefore:ledgerBytes(sourceRoot)},null,2))
}
const requests=[]
const context=github(sourceRoot,requests)
const running=await startServer({root,dbPath:join(root,'review.sqlite'),appDbPath:applicationPaths(root).dbPath,port:0,sync:{rtt:null,github:context}})
running.server.on('request',req=>appendFileSync(join(root,'http-requests.jsonl'),JSON.stringify({at:new Date().toISOString(),method:req.method,url:req.url})+'\n'))
writeFileSync(launchPath,JSON.stringify({pid:process.pid,url:running.url,root,sourceRoot,synthetic:true,recordsAtLaunch:readCalendarEvidence({dbPath:applicationPaths(root).dbPath}).records.length},null,2))
console.log(JSON.stringify({url:running.url,pid:process.pid,root,synthetic:true}))
const close=()=>running.server.close(()=>{writeFileSync(join(root,`provider-requests-${process.pid}.json`),JSON.stringify(requests,null,2));process.exit(0)})
process.on('SIGTERM',close);process.on('SIGINT',close)
