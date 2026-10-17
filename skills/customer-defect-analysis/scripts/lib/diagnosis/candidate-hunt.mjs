import { commentFormat } from '../draft/format-adapter.mjs'
import { assertUsefulNextCheck } from '../draft/compact-projections.mjs'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { isEvidenceLocator } from '../causation/evidence-values.mjs'
import { CLAIM_VOCABULARY } from '../causation/ledger-contract.mjs'

const RUN_ROOT_PREFIX = /^(?:analysis|inhouse|ticket|customer-env|jira-upload)\//
const PLACEHOLDER_LOCATOR = /\b(?:replace-me|tbd|unknown|none)\b/i
const STATUSES = new Set(['skipped', 'complete', 'hunt-failed'])
const REGRESSION = new Set(['proven-regression', 'suspected-regression'])
const SEARCH_OUTCOMES = new Set(['hits', 'empty', 'failed'])
const BLAME_COMMAND = /git log -S|\bblame\b/i
const EMPTY_WORD = /\bempty\b/i
const SUCCESS_WORD = /\bsuccess\b/i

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

function runRootLocator(value) {
  const locator = text(value)
  const path = locator.replace(/#.*$|:\d+(?:-\d+)?$/, '')
  return isEvidenceLocator(locator) && !isGitUrl(locator) && !locator.startsWith('/')
    && !locator.startsWith('~') && !/(?:^|[~/])Documents\/Repository\b/.test(locator)
    && path.split('/').every((segment) => segment && segment !== '.' && segment !== '..')
    && RUN_ROOT_PREFIX.test(locator) && !PLACEHOLDER_LOCATOR.test(locator)
}

function huntCaptureLocator(value) {
  return runRootLocator(value) && text(value).startsWith('analysis/candidate-hunt/')
}

function evidenceList(value) {
  if (typeof value === 'string') return [value]
  return Array.isArray(value) ? value : []
}

function locatorField(value) {
  const locators = evidenceList(value)
  return locators.length > 0 && locators.every(huntCaptureLocator)
}

function skipReason(changeStatus) {
  if (changeStatus === 'no-regression-evidence' || changeStatus === 'unresolved') return changeStatus
  if (changeStatus == null || changeStatus === '') return 'missing-change-status'
  return null
}

function notes(record) {
  return [record?.summary, record?.description, record?.notes].map(text).join(' ')
}

function githubUrlOnly(record, search) {
  const command = text(search?.command)
  if (command.includes('gh search prs')) return false
  return isGitUrl(command) || isGitUrl(record.url) || isGitUrl(search?.url)
}

function introducingErrors(record) {
  const roles = [record.role, record.ticketKeySearch?.role, record.fileBlame?.role]
  return roles.includes('introducing') ? ['hunt must not set introducing'] : []
}

function statusErrors(record, changeStatus) {
  if (!('status' in record) || record.status == null || record.status === '') return ['status is required']
  if (!STATUSES.has(record.status)) return ['status must be skipped, complete, or hunt-failed']
  if (record.status === 'skipped' && skipReason(changeStatus) == null) {
    return ['skipped is invalid when changeStatus is proven-regression or suspected-regression']
  }
  return []
}

function skippedErrors(record, changeStatus) {
  return [
    ...(record.huntSkippedBecause === skipReason(changeStatus) ? [] : ['huntSkippedBecause must match changeStatus']),
    ...(Array.isArray(record.evidence) && record.evidence.length > 0 && record.evidence.every(runRootLocator)
      ? []
      : ['evidence must be a nonempty array of evidence locators']),
  ]
}

function ticketKeyErrors(record, search, { allowFailed }) {
  if (githubUrlOnly(record, search)) return ['GitHub URL is not a hunt command log']
  if (!isObject(search)) return ['ticketKeySearch is required']
  const command = text(search.command)
  const errors = []
  if (!command.includes('gh search prs')) errors.push('ticketKeySearch command must mention gh search prs')
  if (CLAIM_VOCABULARY.test(command)) errors.push('ticketKeySearch command must not use causal vocabulary')
  if (search.outcome === 'success' || (search.outcome === 'empty' && SUCCESS_WORD.test(notes(search)))) {
    errors.push('empty ticket-key search must not be described as success')
  } else if (!SEARCH_OUTCOMES.has(search.outcome)) {
    errors.push('ticketKeySearch outcome must be hits, empty, or failed')
  }
  if (search.outcome === 'failed' && !allowFailed) errors.push('failed search must use status hunt-failed')
  if (!locatorField(search.evidence)) errors.push('ticketKeySearch requires an evidence locator')
  return errors
}

function fileBlameErrors(blame, { required, allowFailed }) {
  if (!isObject(blame)) {
    return required ? ['fileBlame is required when ticket-key search is empty and smoking gun is located'] : []
  }
  const command = text(blame.command)
  const errors = []
  if (!BLAME_COMMAND.test(command)) errors.push('fileBlame command must contain git log -S or blame')
  if (CLAIM_VOCABULARY.test(command)) errors.push('fileBlame command must not use causal vocabulary')
  if (!SEARCH_OUTCOMES.has(blame.outcome)) errors.push('fileBlame outcome must be hits, empty, or failed')
  if (blame.outcome === 'failed' && !allowFailed) errors.push('failed search must use status hunt-failed')
  if (!locatorField(blame.evidence)) errors.push('fileBlame requires an evidence locator')
  return errors
}

function describedAsEmpty(record) {
  const failed = record.ticketKeySearch?.outcome === 'failed' || record.fileBlame?.outcome === 'failed'
  return !failed || EMPTY_WORD.test(notes(record)) || EMPTY_WORD.test(notes(record.ticketKeySearch))
    || EMPTY_WORD.test(notes(record.fileBlame))
    || (record.ticketKeySearch?.outcome === 'empty' && record.fileBlame?.outcome !== 'failed')
}

function completeErrors(record, smokingGunStatus) {
  const needBlame = record.ticketKeySearch?.outcome === 'empty' && smokingGunStatus === 'located'
  return [
    ...ticketKeyErrors(record, record.ticketKeySearch, { allowFailed: false }),
    ...fileBlameErrors(record.fileBlame, { required: needBlame, allowFailed: false }),
  ]
}

function huntFailedErrors(record) {
  return [
    ...ticketKeyErrors(record, record.ticketKeySearch, { allowFailed: true }),
    ...fileBlameErrors(record.fileBlame, { required: false, allowFailed: true }),
    ...(describedAsEmpty(record) ? ['hunt-failed must not be described as empty'] : []),
  ]
}

export function validateCandidateHunt(record, { changeStatus, smokingGunStatus } = {}) {
  if (!isObject(record)) return { valid: false, errors: ['candidate-hunt record must be an object'] }
  const status = statusErrors(record, changeStatus)
  if (status.length > 0) return { valid: false, errors: status }
  const errors = [
    ...introducingErrors(record),
    ...(record.status === 'skipped' ? skippedErrors(record, changeStatus)
      : record.status === 'complete' ? completeErrors(record, smokingGunStatus)
        : huntFailedErrors(record)),
  ]
  return { valid: errors.length === 0, errors }
}

function huntEvidenceLocators(record) {
  return [...new Set([
    ...evidenceList(record.evidence).filter(runRootLocator),
    ...evidenceList(record.ticketKeySearch?.evidence).filter(runRootLocator),
    ...evidenceList(record.fileBlame?.evidence).filter(runRootLocator),
  ])]
}

function sePasteReadyCheck(smokingGun) {
  return smokingGun?.status === 'located' ? text(smokingGun.seNextCheck) : text(smokingGun?.nextLookup)
}

export function assertCandidateHunt({
  analysisDir, ledger, smokingGun, readJson, assertLocalEvidence, analysisRoot, nextChecks, markdown,
}) {
  const expected = sePasteReadyCheck(smokingGun)
  const compact = markdown != null && commentFormat(markdown).format === 'compact'
  if (compact) assertUsefulNextCheck(nextChecks)
  else if (!expected || !String(nextChecks ?? '').includes(expected)) {
    throw new Error('recommended next engineering checks must include the smoking-gun SE next check')
  }
  const huntPath = join(analysisDir, 'candidate-hunt.json')
  if (!REGRESSION.has(ledger?.changeStatus) && !existsSync(huntPath)) return
  const record = readJson(huntPath, 'candidate hunt')
  const result = validateCandidateHunt(record, {
    changeStatus: ledger?.changeStatus, smokingGunStatus: smokingGun?.status,
  })
  if (!result.valid) throw new Error(`candidate hunt is invalid:\n- ${result.errors.join('\n- ')}`)
  assertLocalEvidence({
    root: analysisRoot(analysisDir), locators: huntEvidenceLocators(record), label: 'candidate-hunt evidence',
  })
}
