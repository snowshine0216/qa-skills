import { SAFETY_FLAGS } from '../scan/flags.mjs'
import { hasExactKeys, hasOnlyKeys, isObject, isRelativePath, isTcId, isText, presentFields, refuse } from './blockFields.mjs'

// Optional ai-qa/v1 fields added 2026-11-14 (harness-scorecard Milestone 2, Task 10) so a fix PR can be
// joined to its TCs and judged for unapproved risky changes. All are optional; the original fields keep
// their shape. A reader that rejects unknown keys (the retired strict parser did) must learn these names.
export const EXTENSION_KEYS = ['job', 'build', 'approval', 'assertionChanges', 'risky', 'scan']
const APPROVAL_KEYS = ['approved', 'approvedAt', 'authorizationDigest', 'humanPlanSha256']
const ASSERTION_CHANGE_KEYS = ['tc', 'path', 'flags']
const RISKY_KEYS = ['flag', 'path', 'approved']
const SCAN_KEYS = ['candidateRevision', 'scannerVersion', 'patchDigest']
const SHA256 = /^sha256:[a-f0-9]{64}$/
const REVISION = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/

const isFlag = value => SAFETY_FLAGS.includes(value)
const isIsoTime = value => isText(value) && !Number.isNaN(Date.parse(value))
const optional = (value, check) => value === undefined || check(value)
const listOf = (value, check) => Array.isArray(value) && value.every(check)

const validApproval = value => isObject(value) && hasOnlyKeys(value, APPROVAL_KEYS) &&
  typeof value.approved === 'boolean' && optional(value.approvedAt, isIsoTime) &&
  optional(value.authorizationDigest, digest => SHA256.test(digest)) &&
  optional(value.humanPlanSha256, digest => SHA256.test(digest))

const validAssertionChange = value => hasExactKeys(value, ASSERTION_CHANGE_KEYS) && isTcId(value.tc) &&
  isRelativePath(value.path) && listOf(value.flags, isFlag)

const validRisky = value => hasExactKeys(value, RISKY_KEYS) && isFlag(value.flag) && isRelativePath(value.path) &&
  typeof value.approved === 'boolean'

const validScan = value => hasExactKeys(value, SCAN_KEYS) && REVISION.test(value.candidateRevision) &&
  isText(value.scannerVersion) && SHA256.test(value.patchDigest)

const CHECKS = [
  ['job', isText, 'invalid-job'],
  ['build', value => Number.isInteger(value) && value > 0, 'invalid-build'],
  ['approval', validApproval, 'invalid-approval'],
  ['assertionChanges', value => listOf(value, validAssertionChange), 'invalid-assertion-changes'],
  ['risky', value => listOf(value, validRisky), 'invalid-risky'],
  ['scan', validScan, 'invalid-scan'],
]

/** The extension fields present in `json`, validated; refuses with a reason on the first bad one. */
export function extensionFields(json) {
  CHECKS.forEach(([key, check, reason]) => { if (!optional(json[key], check)) refuse(reason) })
  return presentFields(json, EXTENSION_KEYS)
}
