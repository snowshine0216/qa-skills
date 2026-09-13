import { posix } from 'node:path'
import { canonicalValueDigest } from '../contract/dispatch.mjs'

const HASH = /^[a-f0-9]{64}$/
const DIGEST_FIELDS = ['commandDigest', 'configDigest', 'runtimeDigest', 'toolchainDigest',
  'fixturesDigest', 'schemaDigest', 'claimDigest']
const text = value => typeof value === 'string' && value.trim().length > 0
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const safePath = value => text(value) && !posix.isAbsolute(value) && !value.includes('\\')
  && !value.split('/').includes('..') && posix.normalize(value) === value
const issue = (code, evidenceId, expected, actual) => ({ code, requirementId: 'R15',
  evidenceId: evidenceId || 'evidence-inputs', expected, actual })
const byPath = (left, right) => Buffer.from(left.path ?? '').compare(Buffer.from(right.path ?? ''))
const canonicalInputs = inputs => [...inputs].map(row => ({ path: row?.path, sha256: row?.sha256,
  mode: row?.mode, kind: row?.kind })).sort(byPath)
const same = (left, right) => JSON.stringify(left) === JSON.stringify(right)

const inputIssues = (inputs, evidenceId) => {
  if (!Array.isArray(inputs) || inputs.length === 0) {
    return [issue('EMPTY_EVIDENCE_INPUTS', evidenceId, 'one or more exact dependency inputs', inputs)]
  }
  const rows = inputs.flatMap((row, index) => object(row) && safePath(row.path)
    && HASH.test(row.sha256 ?? '') && text(row.mode) && text(row.kind) ? []
    : [issue('INVALID_EVIDENCE_INPUT', evidenceId, 'canonical path, SHA-256, mode and kind', { index, row })])
  const paths = inputs.map(row => row?.path)
  return new Set(paths).size === paths.length ? rows
    : [...rows, issue('DUPLICATE_EVIDENCE_INPUT', evidenceId, 'unique dependency paths', paths)]
}

export const validateInputManifest = manifest => {
  const evidenceId = manifest?.evidenceId
  const core = object(manifest) ? Object.fromEntries(Object.entries(manifest).filter(([key]) => key !== 'digest')) : null
  const issues = [
    ...(!text(evidenceId) ? [issue('INVALID_EVIDENCE_ID', evidenceId, 'nonempty evidence ID', evidenceId)] : []),
    ...inputIssues(manifest?.inputs, evidenceId),
    ...DIGEST_FIELDS.flatMap(field => HASH.test(manifest?.[field] ?? '') ? []
      : [issue('INVALID_MANIFEST_DIGEST_FIELD', evidenceId, `SHA-256 ${field}`, manifest?.[field])]),
  ]
  if (Array.isArray(manifest?.inputs) && !same(manifest.inputs, canonicalInputs(manifest.inputs))) {
    issues.push(issue('NONCANONICAL_INPUT_ORDER', evidenceId, 'byte-sorted input paths', manifest.inputs.map(row => row?.path)))
  }
  const actual = object(core) ? canonicalValueDigest(core) : null
  if (!HASH.test(manifest?.digest ?? '') || manifest.digest !== actual) {
    issues.push(issue('INPUT_MANIFEST_DIGEST_MISMATCH', evidenceId, actual, manifest?.digest))
  }
  return issues
}

export const resolveEvidenceInputs = ({ evidenceId, declaredInputs, authoritativeSnapshot, environment }) => {
  const authoritative = authoritativeSnapshot?.inputs
  const issues = [
    ...inputIssues(declaredInputs, evidenceId),
    ...inputIssues(authoritative, evidenceId),
    ...DIGEST_FIELDS.flatMap(field => HASH.test(environment?.[field] ?? '') ? []
      : [issue('INVALID_MANIFEST_ENVIRONMENT', evidenceId, `SHA-256 ${field}`, environment?.[field])]),
  ]
  if (inputIssues(declaredInputs, evidenceId).length === 0 && inputIssues(authoritative, evidenceId).length === 0
    && !same(canonicalInputs(declaredInputs), canonicalInputs(authoritative))) {
    issues.push(issue('INCOMPLETE_EVIDENCE_INPUTS', evidenceId,
      canonicalInputs(authoritative), canonicalInputs(declaredInputs)))
  }
  if (!text(evidenceId)) issues.push(issue('INVALID_EVIDENCE_ID', evidenceId, 'nonempty evidence ID', evidenceId))
  if (issues.length > 0) return { manifest: null, issues }
  const core = { evidenceId, inputs: canonicalInputs(declaredInputs),
    ...Object.fromEntries(DIGEST_FIELDS.map(field => [field, environment[field]])) }
  return { manifest: { ...core, digest: canonicalValueDigest(core) }, issues: [] }
}

export const evidenceIdsForChanges = (changes, active, current) => {
  const touched = new Set(changes.flatMap(row => [row.path, row.oldPath].filter(Boolean)))
  return [...active.keys()].filter(id => [...(active.get(id)?.inputs ?? []), ...(current.get(id)?.inputs ?? [])]
    .some(row => touched.has(row.path))).sort()
}

export const changedInputProblems = ({ changes, active, current }) => listChanges(changes).flatMap(change =>
  evidenceIdsForChanges([change], active, current).flatMap(evidenceId => {
    const before = active.get(evidenceId)?.inputs.find(row => row.path === (change.oldPath ?? change.path))
    const after = current.get(evidenceId)?.inputs.find(row => row.path === change.path)
    const expected = { oldSha256: before?.sha256 ?? null, newSha256: after?.sha256 ?? null,
      oldMode: before?.mode ?? null, newMode: after?.mode ?? null }
    const actual = { oldSha256: change.oldSha256, newSha256: change.newSha256,
      oldMode: change.oldMode, newMode: change.newMode }
    return same(expected, actual) ? [] : [{ evidenceId, path: change.path, expected, actual }]
  }))

const listChanges = value => Array.isArray(value) ? value : []
