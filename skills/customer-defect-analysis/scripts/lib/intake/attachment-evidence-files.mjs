import { createHash } from 'node:crypto'
import { lstatSync, readFileSync, realpathSync } from 'node:fs'
import { isAbsolute, relative, resolve, sep } from 'node:path'

export function validateAttachmentEvidenceFiles({ runRoot, ledger }) {
  const root = realpathSync(runRoot)
  const rows = Array.isArray(ledger?.rows) ? ledger.rows : []
  const errors = rows.flatMap((row) => [
    ...archiveDepthErrors(row),
    ...diskEvidenceErrors(root, row),
    ...reviewEvidenceErrors(root, row),
  ])
  return { valid: errors.length === 0, errors }
}

export function assertAttachmentEvidenceFiles(input) {
  const result = validateAttachmentEvidenceFiles(input)
  if (!result.valid) {
    throw new Error(`attachment evidence preflight failed:\n- ${result.errors.join('\n- ')}`)
  }
}

function archiveDepthErrors(row) {
  return row?.downloadStatus !== 'downloaded' && row.archiveDepth !== 0
    ? [`attachment ID ${row.attachmentId} failed or not-downloaded archive requires archiveDepth 0`]
    : []
}

function diskEvidenceErrors(root, row) {
  if (row?.downloadStatus !== 'downloaded') return []
  const target = evidenceTarget(root, row)
  if (target.error) return [target.error]
  return inspectEvidenceFile(root, target.path, row)
}

function evidenceTarget(root, row) {
  if (typeof row.localPath !== 'string' || row.localPath.trim().length === 0 || isAbsolute(row.localPath)) {
    return { error: `attachment ID ${row.attachmentId} localPath must be run-root-relative` }
  }
  const path = resolve(root, row.localPath)
  return isContained(root, path)
    ? { path }
    : { error: `attachment ID ${row.attachmentId} localPath escapes the run root` }
}

function inspectEvidenceFile(root, path, row) {
  let stats
  try {
    stats = lstatSync(path)
  } catch {
    return [`attachment ID ${row.attachmentId} localPath does not exist`]
  }
  if (stats.isSymbolicLink()) return [`attachment ID ${row.attachmentId} localPath must not be a symlink`]
  if (!stats.isFile()) return [`attachment ID ${row.attachmentId} localPath must be a regular file`]
  if (!isContained(root, realpathSync(path))) return [`attachment ID ${row.attachmentId} localPath resolves outside the run root`]
  return [
    ...(stats.size === row.bytes ? [] : [`attachment ID ${row.attachmentId} byte count does not match localPath`]),
    ...(hashFile(path) === row.sha256 ? [] : [`attachment ID ${row.attachmentId} sha256 does not match localPath`]),
  ]
}

function reviewEvidenceErrors(root, row) {
  return Array.isArray(row?.evidence)
    ? row.evidence.flatMap((locator) => inspectReviewEvidence(root, row.attachmentId, locator))
    : []
}

function inspectReviewEvidence(root, attachmentId, locator) {
  const target = reviewEvidenceTarget(root, attachmentId, locator)
  if (target.error) return [target.error]
  let physical
  try {
    physical = realpathSync(target.path)
  } catch {
    return [`attachment ID ${attachmentId} review evidence does not exist: ${locator}`]
  }
  if (!isContained(root, physical)) {
    return [`attachment ID ${attachmentId} review evidence resolves outside the run root: ${locator}`]
  }
  const stats = lstatSync(physical)
  if (!stats.isFile()) return [`attachment ID ${attachmentId} review evidence must be a regular file: ${locator}`]
  if (stats.size === 0) return [`attachment ID ${attachmentId} review evidence must be nonempty: ${locator}`]
  try {
    readFileSync(physical)
    return []
  } catch {
    return [`attachment ID ${attachmentId} review evidence is unreadable: ${locator}`]
  }
}

function reviewEvidenceTarget(root, attachmentId, locator) {
  if (typeof locator !== 'string' || locator.trim().length === 0) {
    return { error: `attachment ID ${attachmentId} review evidence must be a run-root-relative locator` }
  }
  const path = locator.trim().replace(/#.*$/, '').replace(/:\d+(?:-\d+)?$/, '')
  if (isAbsolute(path)) return { error: `attachment ID ${attachmentId} review evidence escapes the run root: ${locator}` }
  const target = resolve(root, path)
  return isContained(root, target)
    ? { path: target }
    : { error: `attachment ID ${attachmentId} review evidence escapes the run root: ${locator}` }
}

function isContained(root, target) {
  const fromRoot = relative(root, target)
  return fromRoot.length > 0 && fromRoot !== '..' && !fromRoot.startsWith(`..${sep}`) && !isAbsolute(fromRoot)
}

function hashFile(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex')
}
