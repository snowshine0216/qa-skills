import {canonicalJson} from '../../../../../../lib/q4-workflow/evidence/codec.mjs'
const entryValue=({snapshot,revisionId,recordedAt,actor,digest})=>({snapshot,revisionId,recordedAt,actor,digest})
export const historyPrefix=(shorter,longer)=>shorter.length<=longer.length &&
 shorter.every((entry,index)=>canonicalJson(entryValue(entry))===canonicalJson(entryValue(longer[index])))
// A divergent incoming branch stays an actual branch, never a synthetic concatenation.
export const retainHistory=(prior=[],incoming=[])=>historyPrefix(incoming,prior)?prior:incoming
export function retainTransportHistory(prior, incoming, transport=[]) {
 // Preserve safe acknowledged entries across current-policy filtering only inside
 // the actual validated transport chain, with a proven complete-entry prefix.
 const safe=transport.filter(entry=>[...prior,...incoming].some(known=>
  canonicalJson(entryValue(known))===canonicalJson(entryValue(entry))))
 return historyPrefix(prior,safe) ? retainHistory(prior,safe) : retainHistory(prior,incoming)
}
export function selectHistory(candidates) {
 const longest=candidates.reduce((best,candidate)=>candidate.history.length>best.length?candidate.history:best,[])
 const complete=candidates.every(candidate=>historyPrefix(candidate.history,longest))
 const first=candidates[0]?.history ?? []
 const mismatch=first.findIndex((entry,index)=>candidates.some(candidate=>index>=candidate.history.length ||
  canonicalJson(entryValue(entry))!==canonicalJson(entryValue(candidate.history[index]))))
 const history=complete?longest:first.slice(0,mismatch<0?first.length:mismatch)
 return {history,selection:{state:complete?'complete':'ambiguous',
  sources:complete?candidates.filter(candidate=>historyPrefix(longest,candidate.history)).map(({history,...source})=>source):[],candidates}}
}
