import { canonicalJson } from '../../../../../../lib/q4-workflow/evidence/codec.mjs'
import { factsDigestOf } from '../../pr/suggest.mjs'
function factsMeaning(facts) {
  if(facts?.detail?.state!=='ok')return facts ?? null
  try { return factsDigestOf({title:facts.title,headRef:facts.headRef,
    loc:facts.suggested?.loc ?? null,resultsBlock:facts.resultsBlock}) }
  catch { return facts }
}
export function prMeaning(item, withAnswer = true) {
  if (item.kind !== 'pull-request' || !item.pr) return null
  const pr=item.pr
  return canonicalJson({id:item.id,key:item.key,stream:item.stream,kind:item.kind,eventTime:item.eventTime,
    repository:pr.repository,number:pr.number,state:pr.state,draft:pr.draft,mergedAt:pr.mergedAt,
    facts:factsMeaning(pr.facts),...(withAnswer?{confirmation:pr.confirmation}:{})})
}
const history = revision => revision.item.pr?.confirmationHistory ?? []
const prefix = (shorter,longer) => shorter.every((entry,index)=>canonicalJson(entry)===canonicalJson(longer[index]))
export function preferPrAnswer(revisions) {
  if (!revisions.every(revision=>prMeaning(revision.item,false)!=null) ||
    new Set(revisions.map(revision=>prMeaning(revision.item,false))).size!==1) return revisions
  const longest=[...revisions].sort((left,right)=>history(right).length-history(left).length)[0]
  // Only a validated append-history extension orders answers; a fork remains ambiguous.
  if(!revisions.every(revision=>prefix(history(revision),history(longest))))return revisions
  return revisions.filter(revision=>history(revision).length===history(longest).length)
}
