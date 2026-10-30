import { NODE_TIMEOUT_MS } from '../../../../../../test-support/childTimeouts.mjs'
import { it, expect } from 'vitest'
import { mkdtempSync, realpathSync, rmSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { registerSources } from '../../../lib/dashboard/registry.mjs'
import { createSyncExecutor } from '../../../lib/dashboard/sync/executor.mjs'
import { applicationPaths, readCalendarEvidence } from '../../../lib/dashboard/record-store.mjs'
import { settled } from '../pr-measures/fixtures.mjs'
import { artifact, row } from './fixtures.mjs'
const command=mutationId=>({mutationId,syncStart:'2026-10-30',syncEnd:'2026-11-01'})
it('first admits registered Script bytes through Sync, retries only failures with original scope, and reopens in a fresh process',async()=>{
 const root=realpathSync(mkdtempSync(join(tmpdir(),'script-sync-'))),appDbPath=applicationPaths(root).dbPath
 const a=artifact(root,'A'),b=artifact(root,'B',[row('B')],{job:'different-job'}),original=readFileSync(join(root,b.path))
 await registerSources({root,sources:[a,b]})
 const executor=createSyncExecutor({root,appDbPath,sync:{rtt:null,github:null}})
 try{
  expect(readCalendarEvidence({dbPath:appDbPath}).records).toHaveLength(0)
  writeFileSync(join(root,b.path),'{}')
  executor.start(command('first'));const partial=await settled(executor)
  expect(partial.state).toBe('partial')
  expect(partial.sources.map(source=>source.state)).toEqual(['succeeded','failed'])
  expect(readCalendarEvidence({dbPath:appDbPath}).records).toHaveLength(1)
  writeFileSync(join(root,b.path),original)
  const retry=executor.start({mutationId:'retry',parentAttemptId:partial.attemptId,expectedRevision:partial.revision},true)
  expect(retry.request.syncStart).toBe('2026-10-30')
  expect(retry.request.requestedSources.map(source=>source.descriptor.id)).toEqual(['B'])
  expect((await settled(executor)).state).toBe('succeeded')
  const retained=readCalendarEvidence({dbPath:appDbPath})
  expect(retained.records).toHaveLength(2)
  const module=new URL('../../../lib/dashboard/record-store.mjs',import.meta.url).href
  const reopened=spawnSync(process.execPath,['--input-type=module','-e',`import {readCalendarEvidence} from ${JSON.stringify(module)}; console.log(JSON.stringify(readCalendarEvidence({dbPath:process.argv[1]})))`,appDbPath],{encoding:'utf8',timeout:NODE_TIMEOUT_MS})
  expect(reopened.status,reopened.stderr).toBe(0)
  expect(JSON.parse(reopened.stdout)).toEqual(retained)
 }finally{executor.close();rmSync(root,{recursive:true,force:true})}
})
it('rolls back Script envelope, revisions and receipt together before terminal commit',async()=>{
 const root=realpathSync(mkdtempSync(join(tmpdir(),'script-atomic-'))),appDbPath=applicationPaths(root).dbPath
 const a=artifact(root)
 await registerSources({root,sources:[a]})
 let fault=true
 const executor=createSyncExecutor({root,appDbPath,sync:{rtt:null,github:null,fault:stage=>{if(fault&&stage==='before-source-commit')throw new Error('INJECTED_FAILURE')}}})
 try{
  executor.start(command('rollback'))
  for(let index=0;index<100&&!executor.errors().length;index++)await new Promise(resolve=>setImmediate(resolve))
  expect(executor.errors()).toHaveLength(1)
  expect(readCalendarEvidence({dbPath:appDbPath})).toMatchObject({records:[],sources:[]})
  fault=false
 }finally{executor.close();rmSync(root,{recursive:true,force:true})}
})
