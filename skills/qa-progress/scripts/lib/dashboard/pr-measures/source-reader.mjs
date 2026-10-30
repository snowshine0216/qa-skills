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
export async function readExisting(reader, number, approvedReviewer) {
  if (!reader) return { facts: null, answer: null, suggestionHistory: [], confirmationHistory: [], gap: 'PR_SOURCE_LEDGER_UNAVAILABLE' }
  const suggestion = await reader.read(suggestionRecordId(number))
  const confirmation = await reader.read(confirmationRecordId(number))
  if (!validFamily(suggestion, 'pr-suggestion', number) || !validFamily(confirmation, 'pr-confirmation', number)) {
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
  return { facts: suggestion ? confirmableFactsOf(suggestion) : null, answer,
    suggestionHistory: suggestion?.history ?? [], confirmationHistory: confirmation?.history ?? [], gap }
}
export function joinedConfirmation(existing, facts) {
  return { state: existing.gap ? 'unavailable' : confirmationStateOf(existing.answer, facts),
    answer: existing.answer?.snapshot ?? null, revision: existing.answer?.revisionId ?? null,
    recordedAt: existing.answer?.recordedAt ?? null, gap: existing.gap }
}
