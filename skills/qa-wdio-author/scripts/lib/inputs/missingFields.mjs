import { QA_PLAN_REQUIRED_ERROR } from './qaPlanPath.mjs'

const isPresent = (value) => String(value ?? '').trim().length > 0

export { QA_PLAN_REQUIRED_ERROR } from './qaPlanPath.mjs'
export const AUTOMATION_USER_REQUIRED_ERROR = '--automation-user is required (no default)'
export const INELIGIBLE_USER_REQUIRED_ERROR = '--ineligible-user is required (no default)'

const pathErrors = (qaPlanErrors) => (
  Array.isArray(qaPlanErrors) ? qaPlanErrors.filter((error) => String(error ?? '').trim()) : []
)

/** Pure: packed inputs gaps. I/O (path + detector) stays in the caller options. */
export function missingInputFields(parsed = {}, options = {}) {
  const { requireIneligibleUser = false, qaPlanErrors = [] } = options
  const missing = []
  const planErrors = pathErrors(qaPlanErrors)
  if (planErrors.length > 0) missing.push(...planErrors)
  else if (!isPresent(parsed.qaPlan)) missing.push(QA_PLAN_REQUIRED_ERROR)
  if (!isPresent(parsed.automationUser)) missing.push(AUTOMATION_USER_REQUIRED_ERROR)
  if (requireIneligibleUser && !isPresent(parsed.ineligibleUser)) {
    missing.push(INELIGIBLE_USER_REQUIRED_ERROR)
  }
  return missing
}
