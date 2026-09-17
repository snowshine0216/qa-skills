import { isAbsolute, relative, resolve } from 'node:path'

export const CASE_KEYS = Object.freeze([
  'BCIN-6936', 'BCIN-6968', 'BCDA-9507', 'BCDA-8065', 'BCFR-4871', 'BCED-4942',
])
export const ATTEMPT_KINDS = Object.freeze([
  'hypothesis eligibility', 'case proof search', 'action evidence',
])
const SCHEMA = 'cdt-stage6-proof-search-proposal/v1'
const OUTPUTS = Object.freeze(['receipts.json', 'case-dispositions.json', 'discovery-checkpoint.json'])
const sameSet = (left, right) => (
  JSON.stringify([...(left ?? [])].sort()) === JSON.stringify([...right].sort())
)
const safeFile = (root, file) => {
  if (typeof file !== 'string' || file === '' || isAbsolute(file) || file.includes('\\')) return false
  const rel = relative(resolve(root), resolve(root, file))
  return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel)
}

export function parseCaseProofSearchArgv(argv) {
  const values = {}
  let dryRun = false
  for (let index = 0; index < argv.length; index += 1) {
    const flag = argv[index]
    if (flag === '--dry-run') {
      if (dryRun) return null
      dryRun = true
      continue
    }
    if (!['--manifest', '--output-root'].includes(flag) || values[flag] || !argv[index + 1]) return null
    values[flag] = argv[index + 1]
    index += 1
  }
  if (!values['--manifest'] || !values['--output-root']) return null
  return {
    manifestPath: resolve(values['--manifest']),
    outputRoot: resolve(values['--output-root']),
    dryRun,
  }
}

function rootIssues(root, index) {
  if (!root || !isAbsolute(root.root)) return [{ code: 'INVALID_ALLOWLIST_ROOT', actual: { index, root } }]
  if (root.access && root.access !== 'node:fs readFile only') {
    return [{ code: 'INVALID_ALLOWLIST_ADAPTER', actual: root.access }]
  }
  const files = root.files
  if (files == null) return []
  if (!Array.isArray(files) || files.length === 0 || files.some((file) => !safeFile(root.root, file))) {
    return [{ code: 'OUTSIDE_ALLOWLIST', actual: files }]
  }
  return []
}

export function validateCaseProofSearchConfig(manifest) {
  const issues = [
    ...(manifest?.schemaVersion === SCHEMA ? [] : [{ code: 'INVALID_PROOF_SEARCH_SCHEMA', actual: manifest?.schemaVersion }]),
    ...(String(manifest?.stageId) === '6' ? [] : [{ code: 'INVALID_PROOF_SEARCH_STAGE', actual: manifest?.stageId }]),
    ...(sameSet(manifest?.caseKeys, CASE_KEYS) ? [] : [{ code: 'INVALID_CASE_SCOPE', actual: manifest?.caseKeys }]),
    ...(sameSet(manifest?.mandatoryAttempts, ATTEMPT_KINDS)
      ? [] : [{ code: 'INVALID_ATTEMPT_SCOPE', actual: manifest?.mandatoryAttempts }]),
    ...(manifest?.remoteReads?.allowed === false ? [] : [{ code: 'REMOTE_READ_FORBIDDEN', actual: manifest?.remoteReads }]),
    ...(Array.isArray(manifest?.allowedRoots) && manifest.allowedRoots.length > 0
      ? manifest.allowedRoots.flatMap(rootIssues)
      : [{ code: 'MISSING_ALLOWLIST' }]),
    ...(sameSet(manifest?.outputs, OUTPUTS) ? [] : [{ code: 'INVALID_OUTPUT_SET', actual: manifest?.outputs }]),
    ...(Number.isInteger(manifest?.budget?.maxFiles) && manifest.budget.maxFiles > 0
      && manifest.budget.maxFiles <= 400 ? [] : [{ code: 'INVALID_MAX_FILES', actual: manifest?.budget?.maxFiles }]),
    ...(Number.isFinite(manifest?.budget?.maxBytes) && manifest.budget.maxBytes > 0
      ? [] : [{ code: 'INVALID_MAX_BYTES', actual: manifest?.budget?.maxBytes }]),
    ...(Number.isFinite(manifest?.budget?.elapsedMsCeiling) && manifest.budget.elapsedMsCeiling > 0
      ? [] : [{ code: 'INVALID_ELAPSED_BUDGET', actual: manifest?.budget?.elapsedMsCeiling }]),
  ]
  return { valid: issues.length === 0, issues }
}

export function allowlistedPinnedPaths(manifest) {
  return manifest.allowedRoots.flatMap((root) => (
    Array.isArray(root.files) ? root.files.map((file) => resolve(root.root, file)) : []
  ))
}
