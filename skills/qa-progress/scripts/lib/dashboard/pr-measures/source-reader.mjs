import { existsSync } from 'node:fs'
import { retainHistory, retainTransportHistory } from './history.mjs'
import { createEvidenceStore } from '../../../../../../lib/q4-workflow/evidence/store.mjs'
import { assertNoLinks } from '../../../../../../lib/q4-workflow/evidence/safety.mjs'
import { assertOwnerAnswer } from '../../confirm/reviewer.mjs'
import { suggestionRecordId } from '../../pr/suggest.mjs'
import { confirmationRecordId, confirmableFactsOf, confirmationStateOf } from '../../confirm/records.mjs'
export const validCounts = value => Number.isSafeInteger(value) && value >= 0
export function validAnswer(value) {
  return value && ['ai-fix', 'new-automation', 'other'].includes(value.kind) &&
    typeof value.humanAssisted === 'boolean' && validCounts(value.tcsFixedCount) && validCounts(value.tcsNotFixedCount) &&
    Number.isSafeInteger(value.tcsFixedCount + value.tcsNotFixedCount)
}
export function readonlyReader(github) {
  if (!github.sourceRoot || !existsSync(assertNoLinks(github.sourceRoot))) return null
  const store = createEvidenceStore({ fixtureRoot: github.sourceRoot })
  return { read: store.read }
}
function validFamily(record, family, number) {
  if (!record) return true
  return record.kind === `qa-progress-${family}` && record.history.every(({ snapshot }) =>
    snapshot.schema === 'qa-progress/v1' && snapshot.type === family &&
    snapshot.repository === 'mstr-kiai/web-dossier' && snapshot.number === number)
}
function validIncomingHistory(record, number, approvedReviewer) {
  return record.history.filter(entry => {
    if (!validFamily({ kind:record.kind, history:[entry] }, 'pr-confirmation', number) || !validAnswer(entry.snapshot.confirmed)) return false
    try { assertOwnerAnswer(entry.snapshot, approvedReviewer); return true } catch { return false }
  })
}
async function readFamily(reader, id, family, number) {
  try {
    const record=await reader.read(id)
    const checked=family==='pr-confirmation' && record ? {kind:record.kind,history:[record]} : record
    return validFamily(checked,family,number) ? {record,gap:null} : {record:null,gap:'PR_LEDGER_FAMILY_INVALID'}
  } catch { return {record:null,gap:'PR_LEDGER_INVALID'} }
}
export async function readExisting(reader, number, approvedReviewer) {
  if (!reader) return { facts:null,answer:null,suggestionHistory:[],confirmationHistory:[],gap:'PR_SOURCE_LEDGER_UNAVAILABLE' }
  const suggestionRead=await readFamily(reader,suggestionRecordId(number),'pr-suggestion',number)
  const confirmationRead=await readFamily(reader,confirmationRecordId(number),'pr-confirmation',number)
  const suggestion=suggestionRead.record,confirmation=confirmationRead.record
  let answer=confirmation,gap=confirmationRead.gap
  if (answer) {
    try {
      assertOwnerAnswer(answer.snapshot,approvedReviewer)
      if (!validAnswer(answer.snapshot.confirmed)) throw new Error('INVALID_PR_ANSWER')
    } catch (error) {answer=null;gap=error.message}
  }
  const history=answer ? validIncomingHistory(answer,number,approvedReviewer) : []
  return {facts:suggestion ? confirmableFactsOf(suggestion) : null,answer,
    suggestionHistory:suggestion?.history ?? [],confirmationHistory:history,
    gap:gap ?? suggestionRead.gap,confirmationMissing:!confirmation,suggestionMissing:!suggestion,
    ...(answer && history.length!==answer.history.length ? {readGap:'PR_CONFIRMATION_HISTORY_QUARANTINED'} : {})}
}
export function joinedConfirmation(existing, facts) {
  return { state: existing.gap ? 'unavailable' : confirmationStateOf(existing.answer, facts),
    answer: existing.answer?.snapshot ?? null, revision: existing.answer?.revisionId ?? null,
    recordedAt: existing.answer?.recordedAt ?? null, gap: existing.gap,
    ...(existing.readGap ? { readGap:existing.readGap } : {}) }
}

export function retainAcknowledgedConfirmation(existing, retained, approvedReviewer) {
  if (!retained) return existing
  const suggestionHistory=retainHistory(retained.suggestionHistory,existing.suggestionHistory)
  const prior=retained.confirmationHistory ?? []
  const safe=validFamily({kind:'qa-progress-pr-confirmation',history:prior},'pr-confirmation',retained.number) &&
    prior.every(entry=>validAnswer(entry.snapshot.confirmed))
  const confirmationHistory=retainTransportHistory(safe?prior:[],existing.confirmationHistory,existing.answer?.history)
  const latest=confirmationHistory.at(-1)
  const readGap=existing.readGap ?? existing.gap ?? (existing.confirmationMissing && prior.length ?
    'PR_CONFIRMATION_RECORD_MISSING' : existing.suggestionMissing && retained.suggestionHistory?.length ? 'PR_SUGGESTION_RECORD_MISSING' : null)
  if (!latest) return {...existing,suggestionHistory,confirmationHistory,...(readGap && !existing.gap?{readGap}:{})}
  let gap=null
  try {assertOwnerAnswer(latest.snapshot,approvedReviewer)} catch (error) {gap=error.message}
  return {...existing,gap,...(readGap?{readGap}:{}),suggestionHistory,confirmationHistory,
    answer:{snapshot:latest.snapshot,revisionId:latest.revisionId,recordedAt:latest.recordedAt}}
}
