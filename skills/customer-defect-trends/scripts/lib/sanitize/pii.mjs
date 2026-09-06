import { parseCustomers } from '../customer/parse.mjs'

const INC_RE = /\bINC\d+\b/gi
const SN_RE = /\bSN\d+\b/gi
const SNOW_URL_RE = /https?:\/\/microstrategy\.service-now\.com\S*/gi

const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

export function stripIncidentIds(text) {
  return String(text).replace(INC_RE, '').replace(SN_RE, '')
}

export function stripServiceNowUrls(text) {
  return String(text).replace(SNOW_URL_RE, '')
}

export function stripTicketLocalNames(text, names) {
  return (names ?? []).reduce((acc, name) => {
    if (typeof name !== 'string' || name.trim().length === 0) return acc
    const pattern = new RegExp(`\\b${escapeRegExp(name.trim())}\\b`, 'gi')
    return acc.replace(pattern, '')
  }, String(text))
}

const stripIdsAndUrls = (text) => stripIncidentIds(stripServiceNowUrls(text))

export function parseAffectedCustomerNames(plaintext) {
  return parseCustomers(plaintext).customers
}

export function stripPii(text, names) {
  return stripTicketLocalNames(stripIdsAndUrls(text), names)
}
