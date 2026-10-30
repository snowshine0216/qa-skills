import { existsSync } from 'node:fs'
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
export async function readExisting(reader, number, approvedReviewer) {
  if (!reader) return { facts: null, answer: null, suggestionHistory: [], confirmationHistory: [], gap: 'PR_SOURCE_LEDGER_UNAVAILABLE' }
  let suggestion, confirmation
  try {
    suggestion = await reader.read(suggestionRecordId(number))
    confirmation = await reader.read(confirmationRecordId(number))
  } catch { return { facts:null, answer:null, suggestionHistory:[], confirmationHistory:[], gap:'PR_LEDGER_INVALID' } }
  if (!validFamily(suggestion, 'pr-suggestion', number) || (confirmation && !validFamily({kind:confirmation.kind,history:[confirmation]}, 'pr-confirmation', number))) {
    return { facts: null, answer: null, suggestionHistory: [], confirmationHistory: [], gap: 'PR_LEDGER_FAMILY_INVALID' }
  }
  let answer = confirmation
  let gap = null
  if (answer) {
    try {
      assertOwnerAnswer(answer.snapshot, approvedReviewer)
      if (answer.snapshot.number !== number || answer.snapshot.repository !== 'mstr-kiai/web-dossier' || !validAnswer(answer.snapshot.confirmed)) throw new Error('INVALID_PR_ANSWER')
    } catch (error) { answer = null; gap = error.message }
  }
  const history = answer ? validIncomingHistory(answer, number, approvedReviewer) : []
  return { facts: suggestion ? confirmableFactsOf(suggestion) : null, answer,
    suggestionHistory: suggestion?.history ?? [], confirmationHistory: history, gap, confirmationMissing: !confirmation,
    ...(answer && history.length !== answer.history.length ? { readGap:'PR_CONFIRMATION_HISTORY_QUARANTINED' } : {}) }
}
export function joinedConfirmation(existing, facts) {
  return { state: existing.gap ? 'unavailable' : confirmationStateOf(existing.answer, facts),
    answer: existing.answer?.snapshot ?? null, revision: existing.answer?.revisionId ?? null,
    recordedAt: existing.answer?.recordedAt ?? null, gap: existing.gap,
    ...(existing.readGap ? { readGap:existing.readGap } : {}) }
}

export function retainAcknowledgedConfirmation(existing, retained, approvedReviewer) {
  const failed = ['PR_SOURCE_LEDGER_UNAVAILABLE','PR_LEDGER_INVALID','PR_LEDGER_FAMILY_INVALID',
    'HUMAN_REVIEWER_REQUIRED','INVALID_REQUEST','INVALID_PR_ANSWER'].includes(existing.gap)
  if (!retained?.confirmation?.answer) return existing
  const history = retained.confirmationHistory, latest = history?.at(-1)
  if (!latest || !validFamily({ kind:'qa-progress-pr-confirmation', history }, 'pr-confirmation', retained.number) || !validAnswer(latest.snapshot.confirmed)) return existing
  if (existing.answer) return { ...existing, confirmationHistory:[...history,
    ...existing.confirmationHistory.filter(entry => !history.some(prior => prior.revisionId === entry.revisionId))] }
  if (!(failed || existing.confirmationMissing)) return existing
  let gap = null
  try { assertOwnerAnswer(latest.snapshot, approvedReviewer) } catch (error) { gap = error.message }
  return { ...existing, gap, readGap:existing.gap ?? 'PR_CONFIRMATION_RECORD_MISSING',
    answer:{ snapshot:latest.snapshot, revisionId:latest.revisionId, recordedAt:latest.recordedAt },
    suggestionHistory:existing.suggestionHistory.length ? existing.suggestionHistory : retained.suggestionHistory,
    confirmationHistory:history }
}
