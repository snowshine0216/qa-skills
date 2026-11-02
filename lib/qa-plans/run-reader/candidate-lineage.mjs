const runPattern=/^[A-Z][A-Z0-9_]*-\d+\/[A-Za-z0-9][A-Za-z0-9._-]*$/
export function candidateLineage(text,id) {
 let context
 try {context=text ? JSON.parse(text) : {}} catch {return {code:'CANDIDATE_LINEAGE_INVALID',originalCandidate:null}}
 const original=context.candidateOrigins?.[id]
 if(original && (!runPattern.test(original.run??'') || !/^DC-\d+$/.test(original.id??'')))return {code:'CANDIDATE_ORIGIN_INVALID',originalCandidate:null}
 return {originalCandidate:original??null,parentRun:context.parentCampaignRun??null,
  relation:context.lineage?.relation??(context.parentCampaignRun?'selected-execution':'execution'),
  selectedCases:Array.isArray(context.selectedCases)?context.selectedCases:null,code:null}
}
