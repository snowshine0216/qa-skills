// Contract checks for the areview reader (SPEC-scorecard-areview §1). Pure. Each check returns the
// accepted value or `{ error }` with the validator's first error; there is no shape detection.
// publicCase validates the FULL case (so a password not marked secret is caught) and hands back
// only toPublic(case) plus the names of unresolved fields: the raw case never leaves this call.
import {
  CASE_FIELD_PATHS, isResolved, toPublic, validateApproval, validateCase, validateOutcome, validateRunSummary,
} from '../../../../../../lib/qa-review/index.mjs'
import { handFromFile } from '../../../../../../lib/qa-review/handResult.mjs'
import { validateScheduleLine } from '../../../../../../lib/qa-review/scheduleLog.mjs'
import { validateSettingsLine } from '../../../../../../lib/schedule/settings.mjs'
import { isIsoUtc, isSafeSessionId } from '../usage/values.mjs'

const first = (check) => (check.ok ? null : check.errors[0] ?? 'invalid')

/** review-summary.json of run `runId` → { summary } | { error }. */
export const checkSummary = (value, runId) => {
  const error = first(validateRunSummary(value))
  if (error) return { error }
  return value.runId === runId ? { summary: toPublic(value) } : { error: `runId: ${value.runId} is not the run folder ${runId}` }
}

const at = (obj, path) => path.split('.').reduce((v, key) => v?.[key], obj)

/** A case file for summary entry `caseId` → { kase (public), unresolved: [path] } | { error }. */
export const publicCase = (raw, caseId) => {
  const error = first(validateCase(raw))
  if (error) return { error }
  if (raw.caseId !== caseId) return { error: `caseId: ${raw.caseId} is not the summary entry ${caseId}` }
  return { kase: toPublic(raw), unresolved: CASE_FIELD_PATHS.filter((path) => !isResolved(at(raw, path))) }
}

const isStringList = (v) => Array.isArray(v) && v.every((s) => typeof s === 'string')

/** A hand/<slug>.json of run `runId` → { record } (public) | { error }. Only final HandResult records pass. */
export const checkHand = (value, runId) => {
  const read = handFromFile(runId, value)
  if (read.error) return { error: read.error }
  if (!isStringList(value.siblings ?? [])) return { error: 'siblings: must be a list of caseIds' }
  const { caseId, verdict, class: cls, when, jira } = toPublic(value)
  return { record: { caseId, verdict, class: cls ?? null, when, jira: jira ?? null, siblings: [...(value.siblings ?? [])] } }
}

const STAMP_SKILLS = ['automation-review', 'automation-review-hand']
const isTime = (v) => v === null || v === undefined || isIsoUtc(v)

const stampDetail = (v) => {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return 'NOT_OBJECT'
  if (v.schema !== 1) return 'SCHEMA'
  if (!STAMP_SKILLS.includes(v.skill)) return 'SKILL'
  if (!isSafeSessionId(v.runtime)) return 'RUNTIME'
  if (!isSafeSessionId(v.sessionId)) return 'SESSION_ID'
  return isTime(v.startedAt) && isTime(v.endedAt) ? null : 'TIME'
}

/** receipts/session-*.json → { session } with plain values only | { error } (a detail code). */
export const checkStamp = (value) => {
  const error = stampDetail(value)
  if (error) return { error }
  const { skill, runtime, sessionId } = value
  return { session: { skill, runtime, sessionId, startedAt: value.startedAt ?? null, endedAt: value.endedAt ?? null } }
}

const LINE_VALIDATORS = Object.freeze({ outcome: validateOutcome, approval: validateApproval, schedule: validateScheduleLine, settings: validateSettingsLine })

/** One registry line → { value } | { error }: outcomes, approvals, schedule-log (T21) and schedule-settings (T23) lines. */
export const checkLine = (kind, value) => {
  const validate = LINE_VALIDATORS[kind]
  const error = validate ? first(validate(value)) : null
  return error ? { error } : { value }
}
