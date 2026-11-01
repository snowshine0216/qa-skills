import { scenario as historyScenario } from './equal-clock.mjs'
import { captureGithub } from '../../../../lib/dashboard/pr-measures/capability.mjs'
import { projectPrEvidence } from '../../../../lib/dashboard/pr-measures/normalize.mjs'
export async function scenario(run, policy='new-owner') {
 return historyScenario(async context=>{
  const initial=await context.sync('initial')
  context.transport.approvedReviewer=policy
  const current=await context.sync('policy-only')
  await run({...context,initial,current,descriptor:captureGithub(context.transport).descriptor})
 })
}
export const guardCases=['reader','root','repository-scope','definition','mode','contract','trackingStart',
 'missing-source','source-id','source-path','source-hash','candidate-id','candidate-path','candidate-hash',
 'record-binding','wrong-pr','facts','membership','answer','confirmation-fork','suggestion-fork','authority-gap']
function alterPr(pr,guard) {
 if(guard==='wrong-pr')return {...pr,number:99}
 if(guard==='facts')return {...pr,facts:{...pr.facts,title:'Conflicting facts'}}
 if(guard==='membership')return {...pr,mergedAt:'2026-10-30T16:00:00Z'}
 if(guard==='answer')return {...pr,confirmationHistory:pr.confirmationHistory.map(e=>({...e,snapshot:{...e.snapshot,confirmed:{...e.snapshot.confirmed,tcsFixedCount:99}}}))}
 if(guard==='authority-gap')return {...pr,confirmationHistory:pr.confirmationHistory.map(e=>({...e,snapshot:{...e.snapshot,sourceRef:''}}))}
 const family=guard==='suggestion-fork'?'suggestion':'confirmation',field=`${family}History`
 return {...pr,[field]:pr[field].map(e=>({...e,digest:'different-complete-entry'}))}
}
export function changedEvidence(value,guard,index) {
 const input=structuredClone(value),record=input.records.find(r=>r.key.endsWith('#1'))
 const candidate=record.selection.candidates[index],revision=record.sourceRevisions.find(r=>r.revision===candidate.revision)
 const source=input.sources.find(s=>s.id===revision.sourceId)
 if(guard==='missing-source'){input.sources=input.sources.filter(s=>s!==source);return input}
 if(guard.startsWith('source-')){source[{ 'source-id':'id','source-path':'path','source-hash':'sha256'}[guard]]='mismatch';return input}
 if(guard.startsWith('candidate-')){candidate[{'candidate-id':'sourceId','candidate-path':'sourcePath','candidate-hash':'sourceSha256'}[guard]]='mismatch';return input}
 if(guard==='record-binding'){revision.item.pr.facts.title='Not the projected item';return input}
 const data=source.envelope.prEvidence,scope=data.acquisition
 if(['reader','root'].includes(guard))scope.sourceReader[guard==='reader'?'id':'root']='different'
 else if(['repository-scope','definition','mode','contract','trackingStart'].includes(guard))
  scope[{'repository-scope':'repository',definition:'definitions'}[guard]??guard]='different'
 else data.entries=data.entries.map(pr=>pr.number===1?alterPr(pr,guard):pr)
 const projected=projectPrEvidence(data).items
 revision.item=projected.find(item=>item.id===record.id) ?? {...revision.item,pr:{...revision.item.pr,number:99}}
 return input
}
