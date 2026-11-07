import {featureFolderKey} from '../featureFolder.mjs'
// An origin run is `<feature folder>/<run>`; the folder may carry a platform slug (`BCIN-1140-web/<run>`).
const validRun=value=>{
 const [feature,run,...rest]=String(value).split('/')
 return rest.length===0 && featureFolderKey(feature)!==null && /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(run??'')
}
export function candidateLineage(text,id) {
 let context
 try {context=text ? JSON.parse(text) : {}} catch {return {code:'CANDIDATE_LINEAGE_INVALID',originalCandidate:null}}
 const original=context.candidateOrigins?.[id]
 if(original && (!validRun(original.run??'') || !/^DC-\d+$/.test(original.id??'')))return {code:'CANDIDATE_ORIGIN_INVALID',originalCandidate:null}
 return {originalCandidate:original??null,parentRun:context.parentCampaignRun??null,
  relation:context.lineage?.relation??(context.parentCampaignRun?'selected-execution':'execution'),
  selectedCases:Array.isArray(context.selectedCases)?context.selectedCases:null,code:null}
}
