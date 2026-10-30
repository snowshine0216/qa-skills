import { it, expect } from 'vitest'
import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { captureSources } from '../../../lib/dashboard/sync/catalog.mjs'
import { readPrSource } from '../../../lib/dashboard/pr-measures/evidence.mjs'
import { ledger, ledgerBytes, github, providerRows, pull } from './fixtures.mjs'
const request={window:{start:'2026-10-29T16:00:00Z',end:'2026-11-01T16:00:00Z'}}
it('keeps changed successful digests stale, equivalent whitespace confirmed, and absent reviewers untrusted',async()=>{
 const root=realpathSync(mkdtempSync(join(tmpdir(),'pr-states-'))),sourceRoot=join(root,'ledger'),requests=[]
 await ledger(sourceRoot)
 try{
  const before=ledgerBytes(sourceRoot),context=github(sourceRoot,requests)
  const capture=()=>captureSources(root,['github-automation-prs'],null,context)[0]
  const original=context.searchPage,details=original.pullDetail
  context.searchPage=Object.assign(async()=>({total_count:5,items:providerRows().map(item=>({...item,title:item.number===1?'  Synthetic   PR 1  ':item.title}))}),{pullDetail:details})
  let result=await readPrSource({root,captured:capture(),request,github:context})
  expect(result.source.items[0].pr.confirmation.state).toBe('confirmed')
  context.searchPage=Object.assign(async()=>({total_count:5,items:providerRows().map(item=>({...item,title:item.number===1?'Changed facts':item.title}))}),{pullDetail:details})
  result=await readPrSource({root,captured:capture(),request,github:context})
  expect(result.source.items[0].pr.confirmation.state).toBe('stale')
  context.approvedReviewer=null
  result=await readPrSource({root,captured:capture(),request,github:context})
  expect(result.source.items[0].pr.confirmation.state).toBe('unavailable')
  expect(result.partial).toBe(true)
  expect(ledgerBytes(sourceRoot)).toEqual(before)
 }finally{rmSync(root,{recursive:true,force:true})}
})
it('keeps selector omissions and scope changes visible and does not broaden searches',async()=>{
 const root=realpathSync(mkdtempSync(join(tmpdir(),'pr-scope-'))),sourceRoot=join(root,'ledger'),requests=[]
 await ledger(sourceRoot)
 try{
  const context=github(sourceRoot,requests)
  const search=Object.assign(async({page})=>({total_count:1001,items:page===1?providerRows():[]}),{pullDetail:async number=>pull(number)})
  context.searchPage=search
  const captured=captureSources(root,['github-automation-prs'],null,context)[0]
  const result=await readPrSource({root,captured,request,github:context})
  expect(result.partial).toBe(true)
  expect(result.receipt.acquisition.omissions.map(item=>item.code)).toEqual(['search-cap','page-ended-early'])
  await expect(readPrSource({root,captured,request,github:{...context,readerId:'different'}})).rejects.toThrow('GITHUB_SCOPE_CHANGED')
 }finally{rmSync(root,{recursive:true,force:true})}
})
it('does not treat a different ledger record family as a genuine owner confirmation',async()=>{
 const {createEvidenceStore}=await import('../../../../../../lib/q4-workflow/evidence/store.mjs')
 const {suggestionFacts,suggestionRecordId}=await import('../../../lib/pr/suggest.mjs')
 const {confirmationRecordId}=await import('../../../lib/confirm/records.mjs')
 const root=realpathSync(mkdtempSync(join(tmpdir(),'pr-family-'))),sourceRoot=join(root,'ledger'),requests=[]
 const store=createEvidenceStore({fixtureRoot:sourceRoot}),facts=suggestionFacts(providerRows()[0],{state:'ok',pull:pull(1)})
 try{
  await store.append({id:suggestionRecordId(1),kind:'qa-progress-pr-suggestion',expectedRevision:null,sourceKey:'suggestion',payload:{...facts,fetchedAt:'2026-10-30T04:00:00Z'},actor:'synthetic',recordedAt:'2026-10-30T04:00:00Z'})
  await store.append({id:confirmationRecordId(1),kind:'unrelated-event',expectedRevision:null,sourceKey:'not-confirmation',payload:{schema:'qa-progress/v1',type:'pr-confirmation',repository:'mstr-kiai/web-dossier',number:1,factsDigest:facts.factsDigest,reviewer:'synthetic-owner',sourceRef:'chat:synthetic/answer',confirmed:{kind:'ai-fix',humanAssisted:true,tcsFixedCount:100,tcsNotFixedCount:0}},actor:'synthetic',recordedAt:'2026-10-30T04:00:00Z'})
  const context=github(sourceRoot,requests),captured=captureSources(root,['github-automation-prs'],null,context)[0]
  const result=await readPrSource({root,captured,request,github:context})
  expect(result.source.items[0].pr.confirmation).toMatchObject({state:'unavailable',gap:'PR_LEDGER_FAMILY_INVALID',answer:null})
 }finally{rmSync(root,{recursive:true,force:true})}
})
