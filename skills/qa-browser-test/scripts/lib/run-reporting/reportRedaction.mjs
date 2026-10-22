import { redactText, redactValue } from '../execution-findings/redaction.mjs'

// The report schema uses code for canonical error codes, not authorization codes.
// Keep that metadata while applying the shared URL/value scrub to every string.
export function redactReportValue(value, secrets = []) {
  if (Array.isArray(value)) return value.map((item) => redactReportValue(item, secrets))
  if (!value || typeof value !== 'object') return redactValue(value, secrets)
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key,
    typeof item === 'string'
      ? key === 'code' ? redactText(item, secrets) : redactValue({ [key]: item }, secrets)[key]
      : redactReportValue(item, secrets)]))
}
