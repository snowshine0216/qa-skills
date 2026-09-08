import { redactCredentials } from '../sanitize/credentials.mjs'
import { parseAffectedCustomerNames, stripPii } from '../sanitize/pii.mjs'

export function sanitizeDeliveryView(source, { names, affectedCustomersPlaintext } = {}) {
  const denylist = names ?? parseAffectedCustomerNames(affectedCustomersPlaintext ?? '')
  const raw = typeof source === 'string' ? source : JSON.stringify(source ?? '')
  return { text: redactCredentials(stripPii(raw, denylist)).text }
}
