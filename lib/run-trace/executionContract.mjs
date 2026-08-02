const supportedVersion = (value) => (value === 2 || value === 3 ? value : null)

const relPaths = (files) => (Array.isArray(files)
  ? files.map((file) => String(file?.rel_path ?? '')).filter(Boolean)
  : [])

const normalized = (path) => String(path ?? '').replaceAll('\\', '/').replace(/^\.\//, '')
const hasSegment = (path, segment) => normalized(path).includes(`/${segment}/`) || normalized(path).startsWith(`${segment}/`)
const ends = (path, name) => normalized(path) === name || normalized(path).endsWith(`/${name}`)

export function artifactContractFamily(path) {
  const value = normalized(path)
  if (ends(value, 'objects_to_create.json') || ends(value, 'test_progress.md')
    || ends(value, 'objects_audit_report.md') || ends(value, 'review_block.json')
    || ends(value, 'gate_block.json')
    || (ends(value, 'review_result.md') && !hasSegment(value, 'reviews/test-plan'))) return 'legacy'
  if (hasSegment(value, 'test_progress') || hasSegment(value, 'reviews/test-plan')
    || ends(value, 'user_approval_result.json')) return 'v2'
  if (ends(value, 'v3_user_feedback.md') || /(^|\/)coverage_v3_[^/]+\.json$/.test(value)) return 'v3'
  return 'common'
}

export const artifactAppliesToContract = (path, contract) => {
  const family = artifactContractFamily(path)
  if (!contract?.version) return true
  if (contract.status !== 'valid') return family === 'common'
  if (contract.version === 3) return family !== 'legacy' && family !== 'v2'
  return family !== 'legacy' && family !== 'v3'
}

const contradictionsFor = (version, files) => relPaths(files).flatMap((path) => {
  const family = artifactContractFamily(path)
  const incompatible = family === 'legacy' || (version === 3 ? family === 'v2' : family === 'v3')
  return incompatible ? [`${path} is a ${family} artifact but the manifest declares v${version}`] : []
})

export function resolveExecutionContract({ coverageManifest, sourcePath = null, scannedFiles = [] } = {}) {
  const version = supportedVersion(coverageManifest?.coverage_contract_version)
  if (version === null) {
    return {
      version: null,
      label: 'unknown',
      status: 'unknown',
      source: sourcePath,
      contradictions: [],
    }
  }
  const contradictions = contradictionsFor(version, scannedFiles)
  return {
    version,
    label: `v${version}`,
    status: contradictions.length > 0 ? 'invalid_mixed' : 'valid',
    source: sourcePath,
    contradictions,
  }
}
