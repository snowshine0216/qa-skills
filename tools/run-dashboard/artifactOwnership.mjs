import { readFileSync, realpathSync } from 'node:fs'
import { isAbsolute, relative } from 'node:path'
import { classifyQpoArtifact } from '../../skills/qa-plan-orchestrator/scripts/lib/cli/phaseArtifactOwnership.mjs'

const isRiskTraceability = (relPath) => /^context\/risk_traceability_[^/]+\.json$/.test(relPath)
export const MAX_OWNERSHIP_METADATA_BYTES = 1024 * 1024
const LEGACY_MAX_VERSION = [0, 16, 20, 0]

const codedError = (code, message, cause = null) => Object.assign(new Error(message, cause ? { cause } : {}), { code })

const parseVersion = (value) => String(value ?? '').split('.').map(Number)

const versionAtMost = (value, ceiling) => {
  const parts = parseVersion(value)
  if (parts.length !== ceiling.length || parts.some((part) => !Number.isInteger(part) || part < 0)) return null
  const firstDifference = parts.findIndex((part, index) => part !== ceiling[index])
  return firstDifference === -1 || parts[firstDifference] < ceiling[firstDifference]
}

const assertConfined = (filePath, runDir) => {
  if (!runDir) return
  const offset = relative(realpathSync(runDir), realpathSync(filePath))
  if (offset === '..' || offset.startsWith('../') || isAbsolute(offset)) {
    throw codedError('OWNERSHIP_METADATA_OUTSIDE_RUN', 'ownership metadata resolves outside the run directory')
  }
}

const readMetadata = (file, { runDir = null } = {}) => {
  if (!isRiskTraceability(file.rel_path)) return null
  if (typeof file.bytes === 'number' && file.bytes > MAX_OWNERSHIP_METADATA_BYTES) {
    throw codedError('OWNERSHIP_METADATA_TOO_LARGE', `ownership metadata exceeds ${MAX_OWNERSHIP_METADATA_BYTES} bytes`)
  }
  assertConfined(file.path, runDir)
  const source = readFileSync(file.path, 'utf8')
  try {
    return JSON.parse(source)
  } catch (error) {
    throw codedError('OWNERSHIP_METADATA_INVALID', `invalid ownership metadata: ${error.message}`, error)
  }
}

export const resolveQpoArtifactOwnership = (file, options = {}) => classifyQpoArtifact({
  relPath: file?.rel_path,
  metadata: readMetadata(file ?? {}, options),
})

export const shouldProjectQpoArtifactOwnership = (report) => {
  if (report?.run?.status !== 'finalized') return false
  const version = report?.run?.provenance?.version_at_start
  const legacy = versionAtMost(version, LEGACY_MAX_VERSION)
  if (legacy === true) return true
  return report?.run?.wiki_generation?.recovered_from_legacy_pending === true
}
