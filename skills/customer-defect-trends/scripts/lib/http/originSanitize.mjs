import { jiraUrlFor } from './issueDetail.mjs'
import { redactCredentials } from '../sanitize/credentials.mjs'
import { stripPii } from '../sanitize/pii.mjs'

const SHA = /^sha256:[a-f0-9]{64}$/
const KEY_PATTERN = /^[A-Z][A-Z0-9]+-[A-Z0-9]+$/
const URL_TOKEN = /\b(?:https?|file):\/\/[^\s<>"']+/gi
const WIN_PATH = /\b[A-Za-z]:\\[^\s<>"']*/g
const POSIX_PATH = /(?:^|[\s"'=(])((?:\.\.?\/|\/)[^\s<>"']+)/g

const collapse = (text) => text.replace(/[ \t]+\n/g, '\n').replace(/[ \t]{2,}/g, ' ').trim()

function stripPathsAndUrls(text) {
  const withoutUrls = String(text).replace(URL_TOKEN, ' ').replace(WIN_PATH, ' ')
  return withoutWin(withoutUrls)
}

function withoutWin(text) {
  return text.replace(POSIX_PATH, (match, token) => match.slice(0, match.length - token.length))
}

function escapeText(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

function sanitizeSummary(text, customers) {
  const stripped = stripPii(typeof text === 'string' ? text : '', customers ?? [])
  const cleaned = collapse(stripPathsAndUrls(redactCredentials(stripped).text))
  if (cleaned === '') return { summary: '', reasons: ['summary-unavailable'] }
  return { summary: escapeText(cleaned), reasons: [] }
}

function whitelistEvidence(refs) {
  const list = Array.isArray(refs) ? refs : []
  const kept = list.filter((ref) => SHA.test(ref))
  return {
    evidenceRefs: kept,
    reasons: list.some((ref) => !SHA.test(ref)) ? ['evidence-locator-withheld'] : [],
  }
}

function trustedJiraUrl(key, base) {
  if (typeof key !== 'string' || !KEY_PATTERN.test(key)) return null
  if (typeof base !== 'string' || base === '') return null
  try {
    const url = new URL(base)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
  } catch {
    return null
  }
  return jiraUrlFor(key, base)
}

function copySource(source) {
  if (source == null) return null
  return Object.freeze({ kind: source.kind, id: source.id, release: source.release ?? null })
}

export function sanitizeOriginRow({ row = {}, preview = null, jiraBrowseBase = '' } = {}) {
  const summary = sanitizeSummary(preview?.summary, preview?.customers)
  const evidence = whitelistEvidence(row.evidenceRefs)
  const reasons = [...summary.reasons, ...evidence.reasons]
  return Object.freeze({
    key: row.key ?? null,
    summary: summary.summary,
    jiraUrl: trustedJiraUrl(row.key, jiraBrowseBase),
    reportBuild: row.reportBuild ?? null,
    source: copySource(row.source),
    decisionState: row.decisionState ?? null,
    originState: row.originState ?? null,
    evidenceRefs: [...evidence.evidenceRefs],
    ...(reasons.length > 0 ? { reasons } : {}),
  })
}

export function sanitizeOriginCase(row = {}) {
  const evidence = whitelistEvidence(row.evidenceRefs)
  return Object.freeze({
    key: row.key ?? null,
    rawReportBuild: row.rawReportBuild ?? '',
    reportBuild: row.reportBuild ?? null,
    reportBuildState: row.reportBuildState ?? null,
    decisionState: row.decisionState ?? null,
    source: copySource(row.source),
    originState: row.originState ?? null,
    evidenceRefs: [...evidence.evidenceRefs],
    proposals: Object.freeze((row.proposals ?? []).map((item) => Object.freeze({
      decision: item.decision, source: copySource(item.source),
    }))),
    ...(evidence.reasons.length > 0 ? { reasons: evidence.reasons } : {}),
  })
}
