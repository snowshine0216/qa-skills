import { commentFormat } from '../draft/format-adapter.mjs'
import { assertCompactBuilds } from '../draft/compact-projections.mjs'
import { join } from 'node:path'
import { isEvidenceLocator } from '../causation/evidence-values.mjs'

const RUN_ROOT_PREFIX = /^(?:analysis|inhouse|ticket|customer-env|jira-upload)\//
const PLACEHOLDER_LOCATOR = /\b(?:replace-me|tbd|unknown|none)\b/i
const QUESTION_PREFIX = /^(?:whether|which|what|how|if)\b/i
const SOURCES = new Set(['api-status', 'account-menu'])
const LIBRARY_KEYS = ['webVersion', 'libraryVersion']
const ISERVER_KEYS = ['iServerVersion', 'iserverVersion']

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

function runRootLocator(value) {
  const locator = text(value)
  return isEvidenceLocator(locator) && !PLACEHOLDER_LOCATOR.test(locator) && !isGitUrl(locator)
    && !locator.startsWith('/') && !isLiveCheckoutPath(locator) && containedSegments(locator)
    && RUN_ROOT_PREFIX.test(locator)
}

function validEvidence(evidence) {
  return Array.isArray(evidence) && evidence.length > 0 && evidence.every(runRootLocator)
}

function versionToken(value) {
  const trimmed = text(value)
  return trimmed.length >= 5 && /\d/.test(trimmed)
    && !/^(?:unknown|tbd|none|n\/a|placeholder)$/i.test(trimmed)
}

function lookupQuestion(value) {
  const trimmed = text(value)
  return trimmed.length >= 24 && (QUESTION_PREFIX.test(trimmed) || /\?\s*$/.test(trimmed))
}

function firstField(value, names) {
  if (!isObject(value)) return ''
  const keys = Object.keys(value)
  for (const name of names) {
    const key = keys.find((candidate) => candidate.toLowerCase() === name.toLowerCase())
    if (key == null) continue
    const raw = value[key]
    if (typeof raw === 'string' && text(raw)) return text(raw)
    if (typeof raw === 'number' && Number.isFinite(raw)) return String(raw)
  }
  return ''
}

export function extractStatusVersions(statusJson) {
  return {
    libraryVersion: firstField(statusJson, LIBRARY_KEYS),
    iServerVersion: firstField(statusJson, ISERVER_KEYS),
  }
}

function statusErrors(record) {
  if (!('status' in record) || record.status == null || record.status === '') {
    return ['status is required']
  }
  return record.status === 'located' || record.status === 'unresolved'
    ? []
    : ['status must be located or unresolved']
}

function sourceError(value, field) {
  return SOURCES.has(text(value)) ? [] : [`${field} must be api-status or account-menu`]
}

function locatedErrors(record) {
  return [
    ...(versionToken(record.libraryVersion) ? [] : ['libraryVersion must be a substantive version token']),
    ...(versionToken(record.iServerVersion) ? [] : ['iServerVersion must be a substantive version token']),
    ...sourceError(record.librarySource, 'librarySource'),
    ...sourceError(record.iServerSource, 'iServerSource'),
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

export function validateDeploymentLineage(record) {
  if (!isObject(record)) return { valid: false, errors: ['deployment-lineage record must be an object'] }
  const status = statusErrors(record)
  if (status.length > 0) return { valid: false, errors: status }
  const errors = record.status === 'located' ? locatedErrors(record) : unresolvedErrors(record)
  return { valid: errors.length === 0, errors }
}

function evidenceList(evidence) {
  return evidence.map((locator) => `\`${text(locator)}\``).join(', ')
}

export function renderDeploymentLineage(record) {
  const validation = validateDeploymentLineage(record)
  if (!validation.valid) {
    throw new Error(`Cannot render invalid deployment-lineage record:\n- ${validation.errors.join('\n- ')}`)
  }
  if (record.status === 'unresolved') {
    return [
      '**Status:** unresolved',
      `**Next lookup:** ${text(record.nextLookup)}`,
      `**Evidence:** ${evidenceList(record.evidence)}`,
    ].join('\n')
  }
  return [
    `**Library version:** ${text(record.libraryVersion)}`,
    `**iServer version:** ${text(record.iServerVersion)}`,
    `**Library source:** ${text(record.librarySource)}`,
    `**iServer source:** ${text(record.iServerSource)}`,
    `**Evidence:** ${evidenceList(record.evidence)}`,
  ].join('\n')
}

export function assertDeploymentLineage({
  analysisDir, markdown, readJson, assertLocalEvidence, analysisRoot,
}) {
  const record = readJson(join(analysisDir, 'deployment-lineage.json'), 'deployment lineage')
  const result = validateDeploymentLineage(record)
  if (!result.valid) throw new Error(`deployment lineage is invalid:\n- ${result.errors.join('\n- ')}`)
  assertLocalEvidence({
    root: analysisRoot(analysisDir), locators: record.evidence, label: 'deployment-lineage evidence',
  })
  const view = commentFormat(markdown)
  if (view.format === 'compact') {
    assertCompactBuilds(markdown, record)
    assertCapturedBuilds({ record, analysisDir, readJson, analysisRoot })
  }
  else if (view.body('deployment') !== renderDeploymentLineage(record)) {
    throw new Error('deployment lineage section must exactly match validated deployment-lineage record')
  }
}

function assertCapturedBuilds({ record, analysisDir, readJson, analysisRoot }) {
  if (record.status !== 'located') return
  const captures = record.evidence.filter((path) => /\.json(?:$|[:#])/.test(path))
    .map((path) => extractStatusVersions(readJson(join(analysisRoot(analysisDir), path.replace(/#.*$|:\d+(?:-\d+)?$/, '')), 'captured deployment status')))
  for (const [field, source] of [['libraryVersion', 'librarySource'], ['iServerVersion', 'iServerSource']]) {
    if (record[source] !== 'api-status') continue
    const values = captures.map((capture) => capture[field]).filter(Boolean)
    if (!values.length || values.some((value) => value !== record[field])) {
      throw new Error(`captured deployment ${field} must match validated build/version`)
    }
  }
}
