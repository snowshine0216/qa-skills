import { isEvidenceLocator } from '../causation/evidence-values.mjs'
import { CLAIM_VOCABULARY } from '../causation/ledger-contract.mjs'

const RUN_ROOT_PREFIX = /^(?:analysis|inhouse|ticket|customer-env|jira-upload)\//
const PLACEHOLDER_LOCATOR = /\b(?:replace-me|tbd|unknown|none)\b/i
const QUESTION_PREFIX = /^(?:whether|which|what|how|if)\b/i

function text(value) {
  return typeof value === 'string' ? value.trim() : ''
}

function isObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function isGitUrl(value) {
  const locator = text(value)
  return /^(?:https?:\/\/|git@)/i.test(locator) || /\.git(?:$|[?#/])/i.test(locator)
}

function isLiveCheckoutPath(value) {
  return /(?:^|[~/])Documents\/Repository\b/.test(text(value))
}

function containedSegments(value) {
  return text(value).replace(/#.*$|:\d+(?:-\d+)?$/, '').split('/')
    .every((segment) => segment && segment !== '.' && segment !== '..')
}

function safeBasename(value) {
  return /^(?!\.{1,2}$)[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(text(value))
}

function relativeRepoPath(value) {
  const path = text(value)
  return Boolean(path) && !path.startsWith('/') && !path.startsWith('~')
    && !isLiveCheckoutPath(path) && containedSegments(path)
}

function runRootLocator(value) {
  const locator = text(value)
  return isEvidenceLocator(locator) && !isGitUrl(locator) && !locator.startsWith('/')
    && !isLiveCheckoutPath(locator) && containedSegments(locator) && RUN_ROOT_PREFIX.test(locator)
}

function validEvidence(evidence) {
  return Array.isArray(evidence) && evidence.length > 0 && evidence.every((item) => (
    isEvidenceLocator(item) && !PLACEHOLDER_LOCATOR.test(item) && !String(item).startsWith('/')
    && !isGitUrl(item) && !isLiveCheckoutPath(item) && containedSegments(item)
  ))
}

function substantive(value) {
  const trimmed = text(value)
  return trimmed.length >= 5 && !/^(?:unknown|tbd|none|n\/a|placeholder)$/i.test(trimmed)
}

function claimFree(value) {
  return !CLAIM_VOCABULARY.test(text(value))
}

function claimFreeSubstantive(value) {
  return substantive(value) && claimFree(value)
}

function longClaimFree(value) {
  return text(value).length >= 24 && claimFree(value)
}

function lookupQuestion(value) {
  const trimmed = text(value)
  return trimmed.length >= 24 && (QUESTION_PREFIX.test(trimmed) || /\?\s*$/.test(trimmed))
}

function statusErrors(record) {
  if (!('status' in record) || record.status == null || record.status === '') {
    return ['status is required']
  }
  return record.status === 'located' || record.status === 'unresolved'
    ? []
    : ['status must be located or unresolved']
}

function locatedErrors(record) {
  return [
    ...(safeBasename(record.repository) ? [] : ['repository must be a safe basename']),
    ...(relativeRepoPath(record.path) ? [] : ['path must be a relative in-repo path']),
    ...(substantive(record.symbol) ? [] : ['symbol must be substantive text']),
    ...(runRootLocator(record.locator) ? [] : ['locator must be a run-root evidence locator']),
    ...(claimFreeSubstantive(record.liveInput)
      ? []
      : ['liveInput must be substantive text without causal vocabulary']),
    ...(claimFreeSubstantive(record.observedOutput)
      ? []
      : ['observedOutput must be substantive text without causal vocabulary']),
    ...(claimFreeSubstantive(record.expectedOutput)
      ? []
      : ['expectedOutput must be substantive text without causal vocabulary']),
    ...(longClaimFree(record.seNextCheck)
      ? []
      : ['seNextCheck must be at least 24 characters without causal vocabulary']),
    ...(validEvidence(record.evidence)
      ? []
      : ['evidence must be a nonempty array of evidence locators']),
  ]
}

function unresolvedErrors(record) {
  return [
    ...(lookupQuestion(record.nextLookup)
      ? []
      : ['nextLookup must be a question of at least 24 characters']),
    ...(validEvidence(record.evidence)
      ? []
      : ['evidence must be a nonempty array of evidence locators']),
  ]
}

export function validateSmokingGun(record) {
  if (!isObject(record)) return { valid: false, errors: ['smoking-gun record must be an object'] }
  const status = statusErrors(record)
  if (status.length > 0) return { valid: false, errors: status }
  const errors = record.status === 'located' ? locatedErrors(record) : unresolvedErrors(record)
  return { valid: errors.length === 0, errors }
}

function evidenceList(evidence) {
  return evidence.map((locator) => `\`${text(locator)}\``).join(', ')
}

export function renderCodePathFindings(record) {
  const validation = validateSmokingGun(record)
  if (!validation.valid) {
    throw new Error(`Cannot render invalid smoking-gun record:\n- ${validation.errors.join('\n- ')}`)
  }
  if (record.status === 'unresolved') {
    return [
      '**Status:** unresolved',
      `**Next lookup:** ${text(record.nextLookup)}`,
      `**Evidence:** ${evidenceList(record.evidence)}`,
    ].join('\n')
  }
  return [
    '**Status:** located',
    `**Repository:** ${text(record.repository)}`,
    `**Path:** ${text(record.path)}`,
    `**Symbol:** ${text(record.symbol)}`,
    `**Locator:** \`${text(record.locator)}\``,
    `**Live input:** ${text(record.liveInput)}`,
    `**Observed output:** ${text(record.observedOutput)}`,
    `**Expected output:** ${text(record.expectedOutput)}`,
    `**SE next check:** ${text(record.seNextCheck)}`,
    `**Evidence:** ${evidenceList(record.evidence)}`,
  ].join('\n')
}
