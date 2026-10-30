import {join} from 'node:path'
import {createEvidenceStore} from '../../../../../../../lib/q4-workflow/evidence/store.mjs'
import {suggestionRecordId} from '../../../../lib/pr/suggest.mjs'
import {confirmationRecordId} from '../../../../lib/confirm/records.mjs'
export const familyId=(family,number)=>family==='suggestion'?suggestionRecordId(number):confirmationRecordId(number)
export const familyPath=(root,family,number)=>join(root,`${familyId(family,number)}.json`)
export async function appendFamily(root,family,number,changes,key) {
 const store=createEvidenceStore({fixtureRoot:root}),id=familyId(family,number),previous=await store.read(id)
 return store.append({id,kind:`qa-progress-pr-${family}`,expectedRevision:previous?.revisionId ?? null,
  sourceKey:key,payload:{...previous?.snapshot,...changes},actor:'synthetic-reporter',recordedAt:'2026-10-30T05:00:00Z'})
}
export const histories=value=>value.pr.details.map(entry=>({number:entry.number,
 suggestionHistory:entry.suggestionHistory,confirmationHistory:entry.confirmationHistory}))
export const safeEntry=({snapshot,revisionId,recordedAt,actor,digest})=>({snapshot,revisionId,recordedAt,actor,digest})
