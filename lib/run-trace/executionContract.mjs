const supportedVersion = (value) => (value === 2 || value === 3 ? value : null)

const relPaths = (files) => (Array.isArray(files)
  ? files.map((file) => String(file?.rel_path ?? '')).filter(Boolean)
  : [])

const normalized = (path) => String(path ?? '').replaceAll('\\', '/').replace(/^\.\//, '')
const hasSegment = (path, segment) => normalized(path).includes(`/${segment}/`) || normalized(path).startsWith(`${segment}/`)
const ends = (path, name) => normalized(path) === name || normalized(path).endsWith(`/${name}`)
const rows = (value) => (Array.isArray(value) ? value.filter((row) => row && typeof row === 'object') : [])
const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)
const objectRows = (value) => (isObject(value) ? Object.entries(value).filter(([, row]) => isObject(row)) : [])

const ARTIFACT_STATES = new Set(['present', 'not_supplied', 'not_applicable', 'skipped', 'missing_required'])

const executionRow = (record) => ({
  key: `${record.stage}::${record.attempt}`,
  stage: record.stage,
  attempt: record.attempt,
  execution_mode: record.execution_mode,
  execution_mode_reason: record.execution_mode_reason,
  expected_llm_calls: record.expected_llm_calls,
  execution_steps: rows(record.execution_steps).map((step) => ({ ...step })),
})

const applicabilityRow = (record) => ({
  path: record.path,
  artifact_state: record.artifact_state,
  applicability_reason: record.applicability_reason ?? null,
  activation_condition: record.activation_condition ?? null,
  impact: record.impact ?? null,
})

const attemptsByStage = (traceRecords) => rows(traceRecords).reduce((attempts, record) => {
  if (!record.stage || !Number.isInteger(record.attempt)) return attempts
  return { ...attempts, [record.stage]: Math.max(attempts[record.stage] ?? 1, record.attempt) }
}, {})

const taskExecutionRows = (taskJson, attempts) => objectRows(taskJson?.stages)
  .filter(([, stage]) => stage.execution_mode)
  .map(([stage, details]) => executionRow({
    ...details,
    stage,
    attempt: Number.isInteger(details.attempt) ? details.attempt : (attempts[stage] ?? 1),
  }))

export function resolveExecutionEvidence({ traceRecords = [], taskJson = null } = {}) {
  const stages = new Map()
  const artifacts = new Map()
  for (const record of rows(traceRecords)) {
    if (record.kind === 'stage' && record.stage && record.execution_mode) {
      const projected = executionRow(record)
      stages.set(projected.key, projected)
    }
    if (record.kind === 'io' && record.path && ARTIFACT_STATES.has(record.artifact_state)) {
      artifacts.set(record.path, applicabilityRow(record))
    }
  }
  for (const stage of taskExecutionRows(taskJson, attemptsByStage(traceRecords))) stages.set(stage.key, stage)
  return { stages: [...stages.values()], artifacts: [...artifacts.values()] }
}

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
