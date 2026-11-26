// Record-wide safety checks for task metrics (SPEC D3): no negative number, evidence inside the run
// folder, and no secret anywhere. Pure. Secrets reuse the repository's detectors: qa-review's
// `secret: true` flag (lib/qa-review/redact.mjs), the persisted-evidence redaction patterns
// (lib/redaction.mjs) and the credential key names (lib/credentialExposure.mjs).
import { isAbsolute, relative, resolve } from 'node:path'
import { credentialKeyPaths } from '../credentialExposure.mjs'
import { secretPaths } from '../qa-review/redact.mjs'
import { redactEvidence } from '../redaction.mjs'
import { childPath, isPlainObject } from './checks.mjs'

// Every [path, value] leaf of a JSON value, with paths like `attempts[0].outcome`.
export const leavesOf = (value, path = '') => {
  if (Array.isArray(value)) return value.flatMap((v, i) => leavesOf(v, `${path}[${i}]`))
  if (isPlainObject(value)) return Object.entries(value).flatMap(([k, v]) => leavesOf(v, childPath(path, k)))
  return [[path === '' ? '(root)' : path, value]]
}

export const negativeNumbers = (record) =>
  leavesOf(record).filter(([, v]) => typeof v === 'number' && v < 0).map(([p]) => `${p}: must not be negative`)

// Credential redactions only: an internal host or lab IP is masked by redactEvidence too, but it is
// not a secret, and a platform version such as 10.11.0.1 would read as an IP.
const SECRET_MARK = /\[REDACTED\]/g
const marks = (text) => (text.match(SECRET_MARK) ?? []).length
const holdsSecret = (text) => marks(redactEvidence(text)) > marks(text)

export const secretErrors = (record) => [
  ...secretPaths(record).map((p) => `${p}: holds a secret`),
  ...credentialKeyPaths(record).map((p) => `${p}: credential key`),
  ...leavesOf(record).filter(([, v]) => typeof v === 'string' && holdsSecret(v)).map(([p]) => `${p}: holds a secret`),
]

const WINDOWS_ABSOLUTE = /^(?:[A-Za-z]:|[\\/])/
const segmentsOf = (path) => path.split(/[\\/]+/)

const escapesRunDir = (path, runDir) => {
  if (!runDir) return false
  const rel = relative(resolve(runDir), resolve(runDir, path))
  return rel.startsWith('..') || isAbsolute(rel)
}

const evidencePathErrors = (path, at, runDir) => {
  if (typeof path !== 'string' || path === '') return [`${at}: must be a non-empty string`]
  if (isAbsolute(path) || WINDOWS_ABSOLUTE.test(path)) return [`${at}: must be a relative path`]
  if (segmentsOf(path).includes('..') || escapesRunDir(path, runDir)) return [`${at}: must stay inside the run folder`]
  return []
}

export const evidenceErrors = (evidence, runDir) => {
  if (!Array.isArray(evidence)) return ['evidence: must be an array']
  return evidence.flatMap((p, i) => evidencePathErrors(p, `evidence[${i}]`, runDir))
}
