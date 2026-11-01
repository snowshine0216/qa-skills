import { factsDigestOf } from '../../pr/suggest.mjs'
import { joinedConfirmation, validAnswer } from './source-reader.mjs'
import { assertOwnerAnswer } from '../../confirm/reviewer.mjs'
const factKeys = ['schema','type','repository','number','title','state','mergedAt','updatedAt','headRef','additions','deletions','changedFiles','detail','bodyDigest','resultsBlock','suggested','factsDigest']
export function retainedFacts(value) {
  if (!value) return null
  return Object.fromEntries(factKeys.filter(key => Object.hasOwn(value,key)).map(key => [key,value[key]]))
}
export function confirmationAuthority(entry, acquisition) {
  const latest = entry.confirmationHistory?.at(-1)
  if (!latest) return { state: entry.confirmation?.gap ? 'unavailable' : 'none', answer:null,revision:null,recordedAt:null,gap:entry.confirmation?.gap ?? null }
  const answer = latest.snapshot
  let gap = null
  try {
    assertOwnerAnswer(answer, acquisition?.sourceReader?.approvedReviewer)
    if (!validAnswer(answer.confirmed) || answer.number !== entry.number || answer.repository !== entry.repository) throw new Error('INVALID_PR_ANSWER')
  } catch (error) { gap = error.message }
  const facts = entry.facts?.detail?.state === 'ok' ? { ...entry.facts,
    factsDigest:factsDigestOf({title:entry.facts.title,headRef:entry.facts.headRef,loc:entry.facts.suggested?.loc ?? null,resultsBlock:entry.facts.resultsBlock}) } : null
  return joinedConfirmation({ gap, readGap:entry.confirmation?.readGap, answer:{ snapshot:answer,revisionId:latest.revisionId,recordedAt:latest.recordedAt } },facts)
}
export function substantiveEntry(entry, acquisition) {
  const { readState, httpStatus, lastGoodObservedAt, ...original } = entry
  return { ...original, facts:retainedFacts(original.facts), confirmation:confirmationAuthority(entry,acquisition) }
}
