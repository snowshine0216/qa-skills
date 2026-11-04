import { authoritativeInstant } from '../../dashboard/calendar/proof-time.mjs'

// Strict provider instant: Jira's `+hhmm` offsets are accepted; anything without a full offset is null.
export const verificationInstant = (value, precision) => authoritativeInstant(
  typeof value === 'string' ? value.replace(/([+-]\d\d)(\d\d)$/, '$1:$2') : value, precision)
