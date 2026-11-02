import { candidateValue } from '../quality/value.mjs'
import * as rtt from '../record-summary.mjs'
import { scriptValue } from '../script-outcomes/contract.mjs'
const rca = item => item?.stream === 'rca'
const script = item => item?.stream === 'script-fix' && item.kind === 'job-outcome'
const pr = item => item?.stream === 'script-fix' && item.kind === 'pull-request'
export const rawVerificationValue = item => item?.kind === 'feature-candidate' ? item.candidate?.value ?? null : item?.stream === 'feature-testing' ? item.featureExecution ?? null : rca(item) ? null : script(item) ? item.script?.value ?? null : pr(item) ? item.pr ?? null : rtt.rawVerificationValue(item)
export function verificationIdentity(item) {
  if (item?.stream === 'feature-testing') return { state: 'resolved', recordId: item.id, providerId: null, reason: 'Native namespace and feature/run; capture qualification is independent.' }
  if (script(item) || pr(item)) return { state: 'resolved', recordId: item.id, providerId: null,
    reason: script(item) ? 'Exact job/build/TC tuple; source binding checked independently.' : 'Repository and PR number; source binding checked independently.' }
  return rtt.verificationIdentity(item)
}
export function verificationEligibility(context) {
  if (context.selection.stream === 'rca') return { state: 'excluded', code: 'RCA_MEMBERSHIP_ONLY', reason: 'Current selector membership is independent of recorded stage events; no correctable RCA field is installed.' }
  if (context.selection.kind === 'feature-candidate') return { state: context.selection.state !== 'ambiguous' && context.eventTime ? 'included' : 'excluded', code: 'CANDIDATE_COHORT', reason: 'Native first-record cohort; technical and human assessments are independent.' }
  if (context.selection.stream === 'feature-testing') return { state: 'excluded', code: 'FEATURE_READ_ONLY', reason: 'Run/Summary uses its own original-start cohort and read-only native evidence.' }
  const kind = context.selection.kind
  if (!['job-outcome', 'pull-request'].includes(kind)) return rtt.verificationEligibility(context)
  const code = context.selection.state === 'ambiguous' ? 'SOURCE_ORDER_AMBIGUOUS' : !context.eventTime ? 'EVENT_TIME_MISSING' : 'ELIGIBLE'
  return { state: code === 'ELIGIBLE' ? 'included' : 'excluded', code,
    reason: code === 'ELIGIBLE' ? 'Retained domain identity and event time.' : context.selection.reason }
}
export const verificationSummary = record => record.kind === 'feature-candidate' ? { candidate: true, unit: 'candidate' } : record.stream === 'feature-testing' ? { execution: true, readOnly: true } : rca(record) ? { membership: true, stage: 'unrecorded' } : ['job-outcome', 'pull-request'].includes(record.kind) ?
  { timed: record.eligibility.state === 'included' ? 1 : 0, untimed: record.eventTime ? 0 : 1, excluded: record.eligibility.state === 'included' ? 0 : 1 } : rtt.verificationSummary(record)
export function correctionValue(action, value) {
  if (action !== 'correct') return null
  if (value && typeof value === 'object' && Object.hasOwn(value, 'verdict')) return candidateValue(value)
  if (value && typeof value === 'object') return scriptValue(value)
  if (typeof value !== 'string' || !value.trim()) throw Object.assign(new Error('VALUE_REQUIRED'), { code: 'VALUE_REQUIRED' })
  if (!['ai-verify-pass', 'ai-verify-failed', 'ai-verify-blocked'].includes(value.trim())) throw Object.assign(new Error('UNSUPPORTED_VALUE'), { code: 'UNSUPPORTED_VALUE' })
  return value.trim()
}
