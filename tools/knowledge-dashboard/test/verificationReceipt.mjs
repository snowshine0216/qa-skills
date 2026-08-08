import { createHash } from 'node:crypto'

export const REVIEW_CENTER_EVIDENCE_PATHS = Object.freeze([
  'a11y.json',
  'acceptance-evidence.json',
  'console.txt',
  'contact-sheets/review-center-desktop-dark.png',
  'contact-sheets/review-center-desktop-light.png',
  'contact-sheets/review-center-mobile-dark.png',
  'contact-sheets/review-center-mobile-light.png',
  'contact-sheets/review-center-tablet-dark.png',
  'contact-sheets/review-center-tablet-light.png',
  'failed-requests.json',
  'results.json',
  'review-center-queue.png',
  'review-center-snapshot.txt',
  'review-summary.md',
  'unit-results.json',
])

const stable = value => Array.isArray(value)
  ? `[${value.map(stable).join(',')}]`
  : value && typeof value === 'object'
    ? `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stable(value[key])}`).join(',')}}`
    : JSON.stringify(value)
const digest = value => `sha256:${createHash('sha256').update(value).digest('hex')}`
const samePaths = paths => paths.length === REVIEW_CENTER_EVIDENCE_PATHS.length
  && paths.every((path, index) => path === REVIEW_CENTER_EVIDENCE_PATHS[index])

export const createEvidenceManifest = evidenceFiles => {
  const paths = Object.keys(evidenceFiles ?? {}).sort()
  if (!samePaths(paths)) throw new Error('Verification evidence paths are incomplete or unexpected')
  const files = paths.map(path => {
    const bytes = evidenceFiles[path]
    if (!(typeof bytes === 'string' || ArrayBuffer.isView(bytes))) throw new Error(`Verification evidence bytes are invalid for ${path}`)
    return Object.freeze({ path, size_bytes: Buffer.byteLength(bytes), digest: digest(bytes) })
  })
  return Object.freeze({ algorithm: 'sha256', files: Object.freeze(files), digest: digest(stable(files)) })
}

const core = receipt => ({ schema_version: receipt.schema_version, commit: receipt.commit, command: receipt.command,
  exit_status: receipt.exit_status, counts: receipt.counts, timestamp: receipt.timestamp, evidence_manifest: receipt.evidence_manifest })
const validManifest = manifest => {
  const files = manifest?.files
  const paths = Array.isArray(files) ? files.map(file => file?.path) : []
  return manifest?.algorithm === 'sha256' && samePaths(paths)
    && files.every(file => Number.isInteger(file.size_bytes) && file.size_bytes > 0 && /^sha256:[a-f0-9]{64}$/.test(file.digest ?? ''))
    && /^sha256:[a-f0-9]{64}$/.test(manifest.digest ?? '')
    && manifest.digest === digest(stable(files))
}

export const createVerificationReceipt = ({ commit, command, exitStatus, passed, failed, timestamp, evidenceFiles }) => {
  if (!/^[a-f0-9]{40}$/.test(commit) || !command || !Number.isInteger(exitStatus)
    || !Number.isInteger(passed) || passed < 0 || !Number.isInteger(failed) || failed < 0 || !timestamp) {
    throw new Error('Verification receipt input is invalid')
  }
  const value = { schema_version: 2, commit, command, exit_status: exitStatus,
    counts: { passed, failed }, timestamp, evidence_manifest: createEvidenceManifest(evidenceFiles) }
  return Object.freeze({ ...value, receipt_digest: digest(stable(value)) })
}

export const verifyVerificationReceipt = (receipt, { commit, evidenceFiles } = {}) => {
  if (receipt?.schema_version !== 2 || !/^[a-f0-9]{40}$/.test(receipt.commit ?? '')
    || typeof receipt.command !== 'string' || !receipt.command
    || !Number.isInteger(receipt.exit_status) || !Number.isInteger(receipt.counts?.passed)
    || !Number.isInteger(receipt.counts?.failed) || !receipt.timestamp
    || !validManifest(receipt.evidence_manifest)
    || !/^sha256:[a-f0-9]{64}$/.test(receipt.receipt_digest ?? '')) return false
  if (commit !== undefined && receipt.commit !== commit) return false
  if (evidenceFiles !== undefined) {
    try {
      if (stable(receipt.evidence_manifest) !== stable(createEvidenceManifest(evidenceFiles))) return false
    } catch { return false }
  }
  return receipt.receipt_digest === digest(stable(core(receipt)))
}
