const RAW_BEARER = /\bBearer\s+(?!\[REDACTED\])[^,;"']+/i
const SENSITIVE_NAME = /authorization|auth|cookie|token|password|pass|pwd|secret|credential|sessionid|apikey/i
const URL_USERINFO = /[a-z][a-z0-9+.-]*:\/\/[^/\s@]*:[^@\s]*@/i
const PERCENT_BYTES = /(?:%[0-9a-f]{2})+/gi
const SENSITIVE_PAYLOAD = '<REDACTED: sensitive payload>'
const DETECTION_LIMIT = 200_000

function substantiveLocator(value) {
  return typeof value === 'string' && /^(?:analysis|inhouse|ticket|requirements|src|tests|diff|console|network)\/[\w./-]+$/.test(value)
}

function sensitiveKey(key) {
  const normalized = String(key).normalize('NFKC').toLowerCase().replace(/[^a-z0-9]/g, '')
  return SENSITIVE_NAME.test(normalized)
}

function detectionView(value) {
  if (value.length > DETECTION_LIMIT) return null
  const plusDecoded = value.replace(/\+/g, ' ')
  const percentDecoded = plusDecoded.replace(PERCENT_BYTES, (encoded) => {
    const bytes = Uint8Array.from(encoded.match(/%[0-9a-f]{2}/gi).map((part) => Number.parseInt(part.slice(1), 16)))
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes)
  })
  return percentDecoded
    .replace(/\\u([0-9a-f]{4})/gi, (_, hex) => String.fromCharCode(Number.parseInt(hex, 16)))
    .normalize('NFKC')
}

function hasSensitiveAssignment(value) {
  const normalized = detectionView(value)
  if (normalized === null) return true
  return SENSITIVE_NAME.test(normalized) && /[=:]/.test(normalized)
}

function hasRawBearer(value) {
  const normalized = detectionView(value)
  return normalized === null || RAW_BEARER.test(normalized)
}

function hasUrlUserinfo(value) {
  const normalized = detectionView(value)
  return normalized === null || URL_USERINFO.test(value) || URL_USERINFO.test(normalized)
}

function isActionBound(event, action) {
  return event?.actionId === action?.id && Number.isFinite(event?.timestamp)
    && event.timestamp >= action.startedAt && event.timestamp <= action.completedAt
}

function structuredJson(value) {
  if (!/^[{\[]/.test(value.trim())) return { state: 'not-json' }
  try {
    const parsed = JSON.parse(value)
    return parsed && typeof parsed === 'object' ? { state: 'parsed', value: parsed } : { state: 'malformed' }
  } catch {
    return { state: 'malformed' }
  }
}

function redactString(value) {
  const structured = structuredJson(value)
  if (structured.state === 'parsed') return JSON.stringify(redactValue(structured.value))
  if (structured.state === 'malformed' || hasSensitiveAssignment(value) || hasRawBearer(value) || hasUrlUserinfo(value)) return SENSITIVE_PAYLOAD
  return value
}

function redactValue(value, key = '') {
  if (sensitiveKey(key)) return '[REDACTED]'
  if (typeof value === 'string') return redactString(value)
  if (Array.isArray(value)) return value.map((item) => redactValue(item))
  if (!value || typeof value !== 'object') return value
  return Object.fromEntries(Object.entries(value).map(([childKey, child]) => [childKey, redactValue(child, childKey)]))
}

function unsafeString(value) {
  const structured = structuredJson(value)
  if (structured.state === 'parsed') return containsUnredactedSensitiveValue(structured.value)
  if (structured.state === 'malformed') return true
  if (value === SENSITIVE_PAYLOAD) return false
  return hasSensitiveAssignment(value) || hasRawBearer(value) || hasUrlUserinfo(value)
}

function containsUnredactedSensitiveValue(value, key = '') {
  if (sensitiveKey(key)) return value !== '[REDACTED]' && value !== 'Bearer [REDACTED]'
  if (typeof value === 'string') return unsafeString(value)
  if (Array.isArray(value)) return value.some((item) => containsUnredactedSensitiveValue(item))
  if (!value || typeof value !== 'object') return false
  return Object.entries(value).some(([childKey, child]) => containsUnredactedSensitiveValue(child, childKey))
}

export function redactRuntimeEvidence({ network = [], consoleEvents = [] }) {
  return { network: network.map((event) => redactValue(event)), consoleEvents: consoleEvents.map((event) => redactValue(event)) }
}

export function validateRuntimeEvidence({ hooksInstalledAt, action, network, consoleEvents, networkArtifact, consoleArtifact }) {
  const correlatedNetwork = network?.length > 0 && network.every((event) => isActionBound(event, action))
  const correlatedConsole = consoleEvents?.length > 0 && consoleEvents.every((event) => isActionBound(event, action))
  const values = [...(network ?? []), ...(consoleEvents ?? [])]
  const validNetworkRow = (row) => row && row.actionId === action?.id && Number.isFinite(row.timestamp)
    && typeof row.method === 'string' && row.method.trim() && typeof row.url === 'string' && row.url.trim()
    && (Number.isInteger(row.status) && row.status >= 100 && row.status <= 599 || typeof row.failure === 'string' && row.failure.trim())
  const validConsoleRow = (row) => row && row.actionId === action?.id && Number.isFinite(row.timestamp)
    && ['error', 'warning'].includes(row.type ?? row.level) && typeof row.message === 'string' && row.message.trim()
    && Object.hasOwn(row, 'source') && Object.hasOwn(row, 'stack')
  const errors = [
    ...(!substantiveLocator(networkArtifact) ? ['networkArtifact must be a contained evidence locator'] : []),
    ...(!substantiveLocator(consoleArtifact) ? ['consoleArtifact must be a contained evidence locator'] : []),
    ...(!(typeof action?.id === 'string' && action.id.trim()) ? ['action.id must be non-empty'] : []),
    ...(!Number.isFinite(hooksInstalledAt) ? ['hooksInstalledAt must be finite'] : []),
    ...(!Number.isFinite(action?.startedAt) || !Number.isFinite(action?.completedAt) || action.completedAt < action.startedAt
      ? ['action must have a valid finite timestamp interval']
      : []),
    ...(!Number.isFinite(hooksInstalledAt) || !Number.isFinite(action?.startedAt) || hooksInstalledAt >= action.startedAt
      ? ['runtime hooks must be installed before the replayed action']
      : []),
    ...(!correlatedNetwork ? ['every network row must correlate to the replayed action'] : []),
    ...(!correlatedConsole ? ['every console row must correlate to the replayed action'] : []),
    ...(!(network ?? []).every(validNetworkRow) ? ['every network row must include actionId, timestamp, method, url, and status or failure'] : []),
    ...(!(consoleEvents ?? []).every(validConsoleRow) ? ['every console row must include actionId, timestamp, level, message, source, and stack'] : []),
    ...(values.some((value) => containsUnredactedSensitiveValue(value)) ? ['runtime evidence contains an unredacted sensitive value'] : []),
  ]
  return { valid: errors.length === 0, errors }
}

export function validateFailureLayerInput(evidence = {}) {
  const bools = ['serverContractSatisfied', 'serverContractViolated']
  const arrays = ['clientFailureEvidence', 'serverFailureEvidence', 'crossLayerEvidence', 'discriminatingEvidence']
  const errors = [
    ...bools.filter((key) => evidence[key] !== undefined && typeof evidence[key] !== 'boolean').map((key) => `${key} must be boolean`),
    ...(evidence.serverContractSatisfied && evidence.serverContractViolated ? ['server contract cannot be both satisfied and violated'] : []),
    ...arrays.filter((key) => evidence[key] !== undefined && (!Array.isArray(evidence[key]) || !evidence[key].every(substantiveLocator)))
      .map((key) => `${key} must be a substantive locator array`),
  ]
  return { valid: errors.length === 0, errors }
}

function artifactPath(runRoot, locator) {
  const root = resolve(runRoot)
  const path = resolve(root, locator)
  return relative(root, path) && !relative(root, path).startsWith('..') ? path : null
}

export function assertRuntimeEvidenceFiles({ runRoot, runtime }) {
  const validation = validateRuntimeEvidence(runtime)
  if (!validation.valid) throw new Error(validation.errors.join('; '))
  const checks = [
    [runtime.networkArtifact, runtime.network],
    [runtime.consoleArtifact, runtime.consoleEvents],
  ]
  for (const [locator, expected] of checks) {
    const path = artifactPath(runRoot, locator)
    if (!path) throw new Error(`runtime artifact escapes run root: ${locator}`)
    const stat = lstatSync(path)
    if (stat.isSymbolicLink() || !stat.isFile() || stat.size === 0) throw new Error(`runtime artifact is unsafe or empty: ${locator}`)
    const physicalRoot = realpathSync(runRoot)
    const physicalPath = realpathSync(path)
    if (relative(physicalRoot, physicalPath).startsWith('..')) throw new Error(`runtime artifact physically escapes run root: ${locator}`)
    if (!isDeepStrictEqual(JSON.parse(readFileSync(path, 'utf8')), expected)) {
      throw new Error(`runtime artifact does not match embedded stream: ${locator}`)
    }
  }
}

function hasEvidence(value) {
  return Array.isArray(value) && value.length > 0
}

export function classifyFailureLayer(evidence) {
  if (!validateFailureLayerInput(evidence).valid) return 'unresolved'
  const discriminates = hasEvidence(evidence.discriminatingEvidence)
  const client = hasEvidence(evidence.clientFailureEvidence)
  const server = hasEvidence(evidence.serverFailureEvidence)
  if (discriminates && client && server && hasEvidence(evidence.crossLayerEvidence)) return 'cross-layer'
  if (discriminates && evidence.serverContractSatisfied && client) return 'frontend-client'
  if (discriminates && evidence.serverContractViolated && server) return 'backend-server'
  return 'unresolved'
}
import { lstatSync, readFileSync, realpathSync } from 'node:fs'
import { relative, resolve } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
