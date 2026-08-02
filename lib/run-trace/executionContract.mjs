const supportedVersion = (value) => (value === 2 || value === 3 ? value : null)

const relPaths = (files) => (Array.isArray(files)
  ? files.map((file) => String(file?.rel_path ?? '')).filter(Boolean)
  : [])

const v3Contradictions = (files) => relPaths(files)
  .filter((path) => path === 'test_progress.md' || path.startsWith('test_progress/'))
  .map((path) => `${path} is a v2 artifact but the manifest declares v3`)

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
  const contradictions = version === 3 ? v3Contradictions(scannedFiles) : []
  return {
    version,
    label: `v${version}`,
    status: contradictions.length > 0 ? 'invalid_mixed' : 'valid',
    source: sourcePath,
    contradictions,
  }
}
