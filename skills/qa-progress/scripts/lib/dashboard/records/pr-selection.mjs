import { canonicalJson } from '../../../../../../lib/q4-workflow/evidence/codec.mjs'
import { factsDigestOf } from '../../pr/suggest.mjs'
const operationalGaps = new Set(['PR_SOURCE_LEDGER_UNAVAILABLE','PR_LEDGER_INVALID','PR_LEDGER_FAMILY_INVALID'])
// With no acknowledged answer, these exact failures describe only ledger availability.
// Keep authority/answer failures and unknown fields meaningful; retain the raw status.
export function unansweredAvailability(pr) {
  const confirmation=pr?.confirmation
  if (!confirmation || pr.confirmationHistory?.length !== 0 || confirmation.answer !== null ||
    confirmation.revision !== null || confirmation.recordedAt !== null) return false
  return (confirmation.state==='none' && confirmation.gap===null) ||
    (confirmation.state==='unavailable' && operationalGaps.has(confirmation.gap))
}
function confirmationMeaning(pr) {
  const {readGap,...confirmation}=pr.confirmation ?? {}
  return unansweredAvailability(pr) ? {...confirmation,state:'none',gap:null} : confirmation
}
function factsMeaning(facts) {
  if(facts?.detail?.state!=='ok')return facts ?? null
  try { return factsDigestOf({title:facts.title,headRef:facts.headRef,
    loc:facts.suggested?.loc ?? null,resultsBlock:facts.resultsBlock}) }
  catch { return facts }
}
export function prMeaning(item, withAnswer = true) {
  if (item.kind !== 'pull-request' || !item.pr) return null
  const pr=item.pr
  const confirmation = confirmationMeaning(pr)
  return canonicalJson({id:item.id,key:item.key,stream:item.stream,kind:item.kind,eventTime:item.eventTime,
    repository:pr.repository,number:pr.number,state:pr.state,draft:pr.draft,mergedAt:pr.mergedAt,
    facts:factsMeaning(pr.facts),...(withAnswer?{confirmation,confirmationHistory:pr.confirmationHistory ?? []}:{})})
}
const history = revision => revision.item.pr?.confirmationHistory ?? []
const prefix = (shorter,longer) => shorter.every((entry,index)=>canonicalJson(entry)===canonicalJson(longer[index]))
function preferWithinScope(revisions) {
  if (!revisions.every(revision=>prMeaning(revision.item,false)!=null) ||
    new Set(revisions.map(revision=>prMeaning(revision.item,false))).size!==1) return revisions
  const longest=[...revisions].sort((left,right)=>history(right).length-history(left).length)[0]
  // Only a validated append-history extension orders answers; a fork remains ambiguous.
  if(!revisions.every(revision=>prefix(history(revision),history(longest))))return revisions
  return revisions.filter(revision=>history(revision).length===history(longest).length)
}
export function preferPrAnswer(revisions, scopeOf) {
  if (!scopeOf) return preferWithinScope(revisions)
  const scopes = revisions.map(scopeOf)
  if (scopes.some(scope => scope == null)) return revisions
  const survivors = [...new Set(scopes)].flatMap(scope =>
    preferWithinScope(revisions.filter((revision, index) => scopes[index] === scope)))
  return revisions.filter(revision => survivors.includes(revision))
}
