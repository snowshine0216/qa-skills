import { sourcedCommitment } from './commitmentSources.mjs'
import { digestValue } from '../evidence/codec.mjs'
import { actualInstant } from '../review/contract.mjs'

export function commitmentState(request, previous, contact, now, risk) {
  const answer = request.answers.find(answer => answer.key === 'commitment')
  const value = answer && ['known', 'correct'].includes(answer.state) ? answer.value : null
  const changed = value && digestValue(value) !== previous?.commitment?.revisionId
  const commitment = changed ? { revisionId: digestValue(value), value, predecessor: previous?.commitment?.revisionId ?? null } : sourcedCommitment(risk, previous)
  const commitmentHistory = commitment && commitment.revisionId !== previous?.commitment?.revisionId ? [...(previous?.commitmentHistory ?? []), commitment] : previous?.commitmentHistory ?? []
  const recorded = previous?.reminders ?? []
  const evidenced = (commitment?.value.evidenced === true || commitment?.deadlineEvidenced === true) && actualInstant(commitment.value.deadline)
  const overdue = evidenced ? Date.parse(now) > Date.parse(commitment.value.deadline) : null
  const newReminder = overdue === true && contact.state === 'permitted' && contact.eligibleReasons.includes('daily') &&
    !recorded.some(item => item.commitmentRevision === commitment.revisionId)
  const reminders = newReminder ? [...recorded, { commitmentRevision: commitment.revisionId, recordedAt: now, invocationSource: request.sourceKey }] : recorded
  const deferrals = answer?.state === 'defer' ? [...(previous?.deferrals ?? []), { answer,
    originalCommitmentRevision: commitment?.revisionId ?? null, recordedAt: now }] : previous?.deferrals ?? []
  return { commitment, commitmentHistory, reminders, deferrals, followUp: { overdue, newReminder, unresolved: Boolean(commitment),
    delivery: 'unknown', deadline: commitment?.value.deadline ?? null,
    reason: evidenced ? null : 'Evidenced commitment deadline unavailable' } }
}
