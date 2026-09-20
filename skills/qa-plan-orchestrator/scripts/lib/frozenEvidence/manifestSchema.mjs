import { isAbsolute, posix } from 'node:path'

export const FROZEN_EVIDENCE_FAMILIES = Object.freeze([
  'jira',
  'github',
  'confluence',
  'figma',
  'wiki_knowledge',
  'capability',
  'knowledge_pack',
  'deep_research',
  'supplemental_research',
  'xf_knowledge',
  'google_maps_research',
  'reference_research',
])

const allowedFamilies = new Set(FROZEN_EVIDENCE_FAMILIES)
const sha256Pattern = /^[0-9a-f]{64}$/
const commitPattern = /^[0-9a-f]{40}$/
const reservedControlTargets = new Set([
  'coverage_spine.json',
  'spine_mapping.json',
])

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const nonEmptyString = (value) => typeof value === 'string' && value.trim().length > 0
const isDateTime = (value) => nonEmptyString(value) && Number.isFinite(Date.parse(value))
const isAbsolutePath = (value) => typeof value === 'string' && isAbsolute(value)

function deepFreeze(value) {
  if (value === null || typeof value !== 'object' || Object.isFrozen(value)) return value
  Object.values(value).forEach(deepFreeze)
  return Object.freeze(value)
}

function immutableResult(document, failures) {
  return deepFreeze({
    ok: failures.length === 0,
    failures: [...failures],
    manifest: deepFreeze(structuredClone(document)),
  })
}

function isSafeRelativePath(value) {
  if (!nonEmptyString(value) || isAbsolute(value) || value.includes('\\')) return false
  const segments = value.split('/')
  return segments.every((segment) => segment.length > 0 && segment !== '.' && segment !== '..')
    && posix.normalize(value) === value
}

function isReservedControlTarget(value) {
  return reservedControlTargets.has(value)
    || /^context\/(?:spine_[^/]+|plan_spine_coverage)\.json$/.test(value)
}

function validateRoot(document, manifestPath, failures) {
  if (!isRecord(document)) {
    failures.push('manifest must be an object')
    return false
  }
  if (!isAbsolutePath(manifestPath)) failures.push('manifestPath must be an absolute path')
  if (!isAbsolutePath(document.manifest_path)) failures.push('manifest_path must be an absolute path')
  if (document.manifest_path !== manifestPath) failures.push('manifest_path must match the loaded manifestPath')
  if (document.schema_version !== 1) failures.push('schema_version must be 1')
  if (!nonEmptyString(document.feature_id)) failures.push('feature_id is required')
  if (!nonEmptyString(document.lane)) failures.push('lane is required')
  if (!Number.isSafeInteger(document.trial) || document.trial < 1) failures.push('trial must be a positive integer')
  if (!isDateTime(document.as_of)) failures.push('as_of must be an ISO date-time')
  if (!commitPattern.test(document.qpo_commit || '')) failures.push('qpo_commit must be a lowercase 40-hex commit')
  if (!isDateTime(document.captured_at)) failures.push('captured_at must be an ISO date-time')
  if (!isRecord(document.families) || Object.keys(document.families).length === 0) failures.push('families must be a non-empty map')
  return true
}

function validateFileRow({ family, row, index, targets, failures }) {
  const label = `families.${family}.files[${index}]`
  if (!isRecord(row)) {
    failures.push(`${label} must be an object`)
    return
  }
  if (!isSafeRelativePath(row.source_path)) failures.push(`${label}.source_path must be a safe relative path`)
  if (!isSafeRelativePath(row.target_path)) failures.push(`${label}.target_path must be a safe relative run path`)
  if (isReservedControlTarget(row.target_path)) failures.push(`${label}.target_path is reserved for orchestrator control artifacts`)
  if (!Number.isSafeInteger(row.byte_size) || row.byte_size < 0) failures.push(`${label}.byte_size must be a non-negative integer`)
  if (!sha256Pattern.test(row.sha256 || '')) failures.push(`${label}.sha256 must be lowercase SHA-256`)
  if (targets.has(row.target_path)) failures.push(`duplicate target_path ${JSON.stringify(row.target_path)}`)
  targets.add(row.target_path)
}

function validateFamily({ family, entry, targets, failures }) {
  if (!allowedFamilies.has(family)) {
    failures.push(`unknown family ${JSON.stringify(family)}`)
    return
  }
  if (!isRecord(entry)) {
    failures.push(`families.${family} must be an object`)
    return
  }
  if (entry.status === 'not_applicable') {
    if (!nonEmptyString(entry.reason)) failures.push(`families.${family}.reason is required for not_applicable`)
    return
  }
  if (entry.status !== 'frozen') {
    failures.push(`families.${family}.status must be frozen or not_applicable`)
    return
  }
  if (!Array.isArray(entry.files) || entry.files.length === 0) {
    failures.push(`families.${family}.files must be a non-empty array for frozen status`)
    return
  }
  entry.files.forEach((row, index) => validateFileRow({ family, row, index, targets, failures }))
}

function validateRequiredFamilies(families, failures) {
  FROZEN_EVIDENCE_FAMILIES
    .filter((family) => !Object.hasOwn(families, family))
    .forEach((family) => failures.push(`missing family ${JSON.stringify(family)}`))
}

// Pure schema validation. Filesystem and digest verification deliberately live
// in manifestIO/materialize so this function remains deterministic.
export function validateFrozenManifest(document, { manifestPath } = {}) {
  const failures = []
  if (!validateRoot(document, manifestPath, failures)) return immutableResult(document, failures)
  const targets = new Set()
  Object.entries(document.families).forEach(([family, entry]) => validateFamily({ family, entry, targets, failures }))
  validateRequiredFamilies(document.families, failures)
  return immutableResult(document, failures)
}
