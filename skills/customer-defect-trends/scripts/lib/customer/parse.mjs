import { adfToText } from '../../../../../lib/jira/adf.mjs'
import { stripIncidentIds, stripServiceNowUrls } from '../sanitize/pii.mjs'

const SNOW_CASE_RE = /microstrategy\.service-now\.com|\bINC\d+\b|\bSN\d+\b/i
const TRAILING_TOKEN_RE = /\s+-\s+\S+\s*$/
const JUNK_ENTITY_RE = /^(Inc\.|LLC|Ltd\.|GmbH)\s*-?$/i
const JUNK_PUNCT_RE = /^[-,;]+$/

export function customerIdentity(displayName) {
  return String(displayName ?? '').trim().toLowerCase()
}

export function plainFromAdfOrText(value) {
  if (value == null) return ''
  if (typeof value === 'string') return value
  return adfToText(value)
}

const collapseWs = (text) => text.replace(/\s+/g, ' ').trim()

const isJunk = (display) => (
  display.length === 0
  || display === '{'
  || display === '}'
  || JUNK_ENTITY_RE.test(display)
  || JUNK_PUNCT_RE.test(display)
)

const cleanedFallbackPart = (part) => collapseWs(stripIncidentIds(stripServiceNowUrls(part)))

const displayFromBraceInner = (inner) => collapseWs(
  stripIncidentIds(stripServiceNowUrls(collapseWs(inner).replace(TRAILING_TOKEN_RE, ''))),
)

function topLevelBraceInners(plaintext) {
  const inners = []
  let depth = 0
  let start = -1
  for (let i = 0; i < plaintext.length; i += 1) {
    const ch = plaintext[i]
    if (ch === '{') {
      if (depth === 0) start = i + 1
      depth += 1
      continue
    }
    if (ch !== '}' || depth === 0) continue
    depth -= 1
    if (depth === 0 && start >= 0) {
      inners.push(plaintext.slice(start, i))
      start = -1
    }
  }
  return inners
}

function firstSeenCustomers(names) {
  const seen = new Set()
  return names.reduce((customers, display) => {
    if (isJunk(display)) return customers
    const identity = customerIdentity(display)
    if (identity.length === 0 || seen.has(identity)) return customers
    seen.add(identity)
    return [...customers, display]
  }, [])
}

const namesFromPlaintext = (plaintext) => {
  const inners = topLevelBraceInners(plaintext)
  if (inners.length > 0) return firstSeenCustomers(inners.map(displayFromBraceInner))
  return firstSeenCustomers(plaintext.split(/[,\n]/).map(cleanedFallbackPart))
}

export function parseCustomers(plaintext) {
  if (typeof plaintext !== 'string' || plaintext.length === 0) {
    return { customers: [], hasServiceNowCase: false }
  }
  return {
    customers: namesFromPlaintext(plaintext),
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
