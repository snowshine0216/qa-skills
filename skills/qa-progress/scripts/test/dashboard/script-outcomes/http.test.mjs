import { it, expect } from 'vitest'
import { mkdtempSync,realpathSync,rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { startServer } from '../../../lib/dashboard/server.mjs'
import { admitApplicationRecords,applicationPaths } from '../../../lib/dashboard/record-store.mjs'
import { artifact } from './fixtures.mjs'
it('returns known typed correction rejections at HTTP400 and accepts a fresh corrected mutation',async()=>{
 const root=realpathSync(mkdtempSync(join(tmpdir(),'script-http-'))),appDbPath=applicationPaths(root).dbPath
 await admitApplicationRecords({root,dbPath:appDbPath,sources:[artifact(root)]})
 const {server,url}=await startServer({root,dbPath:join(root,'review.sqlite'),appDbPath,port:0,sync:{rtt:null,github:null}})
 try{
  const id='script:["synthetic-job","10","TC-1"]',path=`${url}/api/record-identities/v1-${encodeURIComponent(id)}/corrections`
  const value={outcome:'fixed',class:'script',reason:'owner-declined',note:'Owner claim'}
  const post=async body=>{const response=await fetch(path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});return{status:response.status,body:await response.json()}}
  expect(await post({action:'correct',expectedRevision:1,mutationId:'invalid',value:{...value,rerunProof:true},reason:'Cannot edit proof'})).toEqual({status:400,body:{error:'UNSUPPORTED_VALUE'}})
  expect(await post({action:'correct',expectedRevision:1,mutationId:'valid',value,reason:'Typed claim only'})).toMatchObject({status:200,body:{revision:2,script:{verifiedFixed:false}}})
 }finally{await new Promise(resolve=>server.close(resolve));rmSync(root,{recursive:true,force:true})}
})
