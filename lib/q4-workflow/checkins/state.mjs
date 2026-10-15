import { digestValue } from '../evidence/codec.mjs'
import { effectiveAnswers } from './answers.mjs'
import { sourceReceipts } from './sources.mjs'
import { commitmentState } from './commitments.mjs'
import { projectContact } from './calendar.mjs'
import { prefill, questionsFor } from './questions.mjs'

export function nextState(request, risk, previous, now, supplemental) {
  const answers = effectiveAnswers(previous?.answers, request.answers)
  const contact = projectContact(now, request.triggers, request.calendar)
  const commitments = commitmentState(request, previous, contact, now, risk)
  const materialRevision = digestValue({ concern: risk.concern.resultRevisionId,
    progress: risk.progress.map(item => item.resultRevisionId), commitment: commitments.commitment?.revisionId ?? null })
  const prefilled = prefill(risk)
  const reasons = [...new Set([...(previous?.batch.materialRevision === materialRevision ? previous.batch.reasons : []), ...request.triggers, ...risk.triggers])]
  const questions = questionsFor(prefilled, answers)
  const sameMaterial = previous?.batch.materialRevision === materialRevision
  const newStandalone = contact.state === 'permitted' && questions.length > 0 && !(sameMaterial && previous.batch.presented)
  const urgentInformation = [...(previous?.urgentInformation ?? []), ...(request.urgency ? [request.urgency] : [])]
  const sourceHistory = previous?.sourceHistory ?? []
  const sourceChanged = !sourceHistory.length || digestValue(sourceHistory.at(-1).concernRef) !== digestValue(request.concernRef)
  const answerHistory = [...(previous?.answerHistory ?? []), ...request.answers.map(answer => ({ answer, actor: request.actor, recordedAt: now }))]
  return { calendar: request.calendar ?? { status: 'unknown' }, sourceRead: supplemental, sources: sourceReceipts(risk, supplemental), answerHistory, sourceHistory: sourceChanged ? [...sourceHistory, { concernRef: request.concernRef, recordedAt: now,
      reconciliation: request.reconciliation ?? null }] : sourceHistory, ...commitments, newStandalone, urgentInformation, schema: 'q4-checkins/v1', concernRef: request.concernRef, operationDigest: digestValue(request),
    contact, lifecycle: request.interrupted === true ? 'interrupted' : questions.length ? 'awaiting-input' : 'answered', answers,
    batch: { materialRevision, reasons, prefilled, questions, presented: newStandalone || sameMaterial && previous.batch.presented || false }, aging: risk.aging,
    driver: { receipt: request.driverReceipt ?? { status: 'not-read' }, manualFallback: true },
    discoveryTime: request.discoveryTime ?? { state: 'unknown', reason: 'Actual discovery time not supplied' },
    recordedAt: now, sourceAsOf: risk.sourceAsOf, riskReview: risk.review,
    gaps: risk.gaps, communication: { delivery: 'unknown', acknowledgment: 'unknown', customerResolution: 'unknown' } }
}
