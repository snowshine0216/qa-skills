import { validateInput } from '../confirmation/contract.mjs'
import { assertJsonValue } from '../../../../../../lib/q4-workflow/evidence/values.mjs'
import { assertSafeContent } from '../../../../../../lib/q4-workflow/evidence/safety.mjs'
import { retainedReceipt } from './receipts.mjs'

export const FACT_FIELDS = ['symptom', 'expectedBehavior', 'scope', 'checks', 'target', 'targetLinks', 'assignment', 'qualification']
const INPUT_FIELDS = ['apiVersion', 'permitted', 'sourceKey', 'actor', 'jiraKey', 'checks', 'workId', 'taskKind',
  'symptom', 'expectedBehavior', 'scope', 'target', 'trackedFixes', 'relatedIdentities', 'goalLinks', 'sourceKind',
  'materialConflicts', 'gaps', 'residualRisk', 'nextOwner', 'neededDecision', 'dueTime', 'effort', 'usage',
  'sourceAsOf', 'executionFingerprint', 'evidenceFingerprint']

export function validateRequest(request) {
  assertJsonValue(request)
  assertSafeContent(request)
  if (!request || Object.keys(request).some(key => !['input', 'snapshots', 'safety', 'continue', 'jira'].includes(key))) throw new Error('INVALID_CONTRACT')
  validateInput(request.input)
  if (Object.keys(request.input).some(key => !INPUT_FIELDS.includes(key))) throw new Error('INVALID_CONTRACT')
  if (request.input.resume) throw new Error('INVALID_CONTRACT')
  if (request.jira && request.jira.issueKey !== request.input.jiraKey) throw new Error('INVALID_CONTRACT')
  for (const snapshot of request.snapshots ?? []) {
    if (snapshot.permitted !== true || snapshot.sanitized !== true || !Array.isArray(snapshot.facts)) throw new Error('INVALID_CONTRACT')
    if (snapshot.facts.some(fact => !FACT_FIELDS.includes(fact.field) || !fact.authority ||
      !['current', 'historical'].includes(fact.temporal))) throw new Error('INVALID_CONTRACT')
    retainedReceipt(snapshot)
  }
  return structuredClone(request)
}
