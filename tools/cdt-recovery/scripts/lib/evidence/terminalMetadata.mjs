import { createHash } from 'node:crypto'
import { posix } from 'node:path'
import { canonicalValueDigest } from '../contract/dispatch.mjs'

const HASH = /^[a-f0-9]{64}$/
const OID = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const safePath = value => typeof value === 'string' && value.length > 0 && !posix.isAbsolute(value)
  && !value.includes('\\') && !value.split('/').includes('..') && posix.normalize(value) === value
const same = (left, right) => JSON.stringify(left) === JSON.stringify(right)
const issue = (code, expected, actual) => ({ code, requirementId: 'R15',
  evidenceId: 'terminal-metadata', expected, actual })
const digest = bytes => createHash('sha256').update(bytes).digest('hex')
const findBytes = (source, hash) => source instanceof Map ? source.get(hash) : source?.[hash]

const artifactIssues = (metadata, bytesByHash) => metadata.flatMap(row => {
  const shape = isObject(row) && safePath(row.path) && HASH.test(row.sha256 ?? '')
  if (!shape) return [issue('INVALID_TERMINAL_METADATA_ARTIFACT', 'safe path and SHA-256', row)]
  const bytes = findBytes(bytesByHash, row.sha256)
  const actual = bytes === undefined || bytes === null ? null : digest(bytes)
  return actual === row.sha256 ? [] : [issue('TERMINAL_METADATA_ARTIFACT_MISMATCH', row.sha256, actual)]
})

export const validateTerminalMetadata = ({ frozenExecution, metadataDelta, authoritativeGit, artifactBytes }) => {
  const metadata = Array.isArray(metadataDelta?.metadata) ? metadataDelta.metadata : []
  const paths = metadata.map(row => row?.path)
  const expectedPaths = [...(frozenExecution?.metadataPaths ?? [])].sort()
  const actualPaths = [...paths].sort()
  const gitPaths = [...(authoritativeGit?.changedPaths ?? [])].sort()
  const executionValid = HASH.test(frozenExecution?.packetDigest ?? '')
    && metadataDelta?.executionPacketDigest === frozenExecution.packetDigest
  const gitValid = OID.test(metadataDelta?.acceptedHead ?? '') && OID.test(metadataDelta?.mergeCommit ?? '')
    && metadataDelta.acceptedHead === authoritativeGit?.acceptedHead
    && metadataDelta.mergeCommit === authoritativeGit?.mergeCommit && authoritativeGit?.reachable === true
  const deltaValid = metadata.length > 0 && new Set(paths).size === paths.length
    && same(actualPaths, expectedPaths) && same(gitPaths, expectedPaths)
  const issues = [
    ...(!executionValid ? [issue('TERMINAL_EXECUTION_PACKET_MISMATCH', frozenExecution?.packetDigest,
      metadataDelta?.executionPacketDigest)] : []),
    ...(!gitValid ? [issue('TERMINAL_METADATA_REACHABILITY_MISMATCH', metadataDelta, authoritativeGit)] : []),
    ...(!deltaValid ? [issue('TERMINAL_METADATA_DELTA_MISMATCH', expectedPaths,
      { metadata: actualPaths, git: gitPaths })] : []),
    ...artifactIssues(metadata, artifactBytes),
  ]
  if (issues.length > 0) return { valid: false, receipt: null, issues }
  const body = { schema: 'cdt-terminal-metadata/v1', executionPacketDigest: frozenExecution.packetDigest,
    acceptedHead: metadataDelta.acceptedHead, mergeCommit: metadataDelta.mergeCommit,
    metadata: metadata.map(row => ({ ...row })), reachable: true }
  return { valid: true, receipt: { ...body, digest: canonicalValueDigest(body) }, issues: [] }
}
