import { adfToText } from '../../../../../lib/jira/adf.mjs'
import { stripIncidentIds, stripServiceNowUrls } from '../sanitize/pii.mjs'

const SNOW_CASE_RE = /microstrategy\.service-now\.com|\bINC\d+\b|\bSN\d+\b/i

export function customerIdentity(displayName) {
  return String(displayName ?? '').trim().toLowerCase()
}

export function plainFromAdfOrText(value) {
  if (value == null) return ''
  if (typeof value === 'string') return value
  return adfToText(value)
}

const cleanedPart = (part) => stripIncidentIds(stripServiceNowUrls(part)).trim()

const firstSeenCustomers = (plaintext) => {
  const seen = new Set()
  return plaintext.split(/[,\n]/).reduce((customers, part) => {
    const display = cleanedPart(part)
    const identity = customerIdentity(display)
    if (display.length === 0 || seen.has(identity)) return customers
    seen.add(identity)
    return [...customers, display]
  }, [])
}

export function parseCustomers(plaintext) {
  if (typeof plaintext !== 'string' || plaintext.length === 0) {
    return { customers: [], hasServiceNowCase: false }
  }
  return {
    customers: firstSeenCustomers(plaintext),
    hasServiceNowCase: SNOW_CASE_RE.test(plaintext),
  }
}

const optionPlaintext = (value) => {
  if (
    value
    && typeof value === 'object'
    && !Array.isArray(value)
    && typeof value.value === 'string'
    && value.content == null
  ) {
    return value.value
  }
  return plainFromAdfOrText(value)
}

export function parseIssueCustomers({ affectedCustomers, serviceNowCase } = {}) {
  const parsed = parseCustomers(plainFromAdfOrText(affectedCustomers))
  const casePlain = optionPlaintext(serviceNowCase).trim()
  return {
    customers: parsed.customers,
    hasServiceNowCase: parsed.hasServiceNowCase || casePlain.length > 0,
  }
}
