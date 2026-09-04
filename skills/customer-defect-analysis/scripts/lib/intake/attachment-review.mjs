import { isSubstantiveEvidenceValue } from '../causation/evidence-values.mjs'

const REVIEWED = 'reviewed'
const BLOCKED = 'blocked'

export function buildAttachmentReviewLedger({ attachments, downloads, reviews }) {
  const downloadById = indexByAttachmentId(downloads)
  const reviewById = indexByAttachmentId(reviews)
  return {
    rows: attachments.map((attachment) => buildRow(attachment, downloadById, reviewById)),
  }
}

export function validateAttachmentReviewLedger({ attachments, ledger }) {
  const expectedIds = new Set(attachments.map(({ id }) => String(id)))
  const rows = Array.isArray(ledger?.rows) ? ledger.rows : []
  const errors = [
    ...unknownIdErrors(rows, expectedIds),
    ...attachmentErrors(attachments, rows),
  ]
  return { valid: errors.length === 0, errors }
}

function buildRow(attachment, downloads, reviews) {
  const attachmentId = String(attachment.id)
  const download = downloads.get(attachmentId) ?? { status: 'missing' }
  const review = reviews.get(attachmentId) ?? { status: 'missing' }
  return {
    attachmentId,
    filename: attachment.filename,
    jiraMimeType: attachment.mimeType ?? null,
    jiraBytes: attachment.size ?? null,
    downloadStatus: download.status,
    sha256: download.sha256 ?? null,
    bytes: download.bytes ?? null,
    mimeType: download.mimeType ?? attachment.mimeType ?? null,
    localPath: download.localPath ?? null,
    status: review.status,
    method: review.method ?? null,
    observations: review.observations ?? [],
    evidence: review.evidence ?? [],
    archiveDepth: review.archiveDepth ?? 0,
    blockedReason: review.blockedReason ?? null,
    nextRequest: review.nextRequest ?? null,
  }
}

function indexByAttachmentId(entries = []) {
  return new Map(entries.map((entry) => [String(entry.attachmentId), entry]))
}

function unknownIdErrors(rows, expectedIds) {
  return rows
    .filter((row) => !expectedIds.has(String(row.attachmentId)))
    .map((row) => `attachment ID ${row.attachmentId} is not present in the Jira snapshot`)
}

function attachmentErrors(attachments, rows) {
  return attachments.flatMap((attachment) => {
    const attachmentId = String(attachment.id)
    const matchingRows = rows.filter((row) => String(row.attachmentId) === attachmentId)
    return [
      ...rowCountErrors(attachmentId, matchingRows.length),
      ...matchingRows.flatMap((row) => rowErrors(attachment, row)),
    ]
  })
}

function rowCountErrors(attachmentId, count) {
  if (count === 1) return []
  if (count === 0) return [`attachment ID ${attachmentId} must have exactly one review row`]
  return [`attachment ID ${attachmentId} has duplicate review rows`]
}

function rowErrors(attachment, row) {
  return [
    ...snapshotMetadataErrors(attachment, row),
    ...downloadErrors(row),
    ...reviewErrors(row),
    ...archiveErrors(attachment, row),
  ]
}

function snapshotMetadataErrors(attachment, row) {
  return [
    ...(row.filename === attachment.filename ? [] : [`attachment ID ${row.attachmentId} filename does not match the Jira snapshot`]),
    ...(row.jiraMimeType === (attachment.mimeType ?? null) ? [] : [`attachment ID ${row.attachmentId} jiraMimeType does not match the Jira snapshot`]),
    ...(row.jiraBytes === (attachment.size ?? null) ? [] : [`attachment ID ${row.attachmentId} jiraBytes does not match the Jira snapshot`]),
  ]
}

function downloadErrors(row) {
  if (row.downloadStatus === 'downloaded') return []
  if (row.status === BLOCKED && hasBlockedDetails(row)) return []
  return [`attachment ID ${row.attachmentId} download ${row.downloadStatus} without a blocked review reason and next request`]
}

function reviewErrors(row) {
  if (row.status === REVIEWED) return reviewedRowErrors(row)
  if (row.status !== BLOCKED) return [`attachment ID ${row.attachmentId} must be reviewed or explicitly blocked`]
  return blockedDetailErrors(row)
}

function reviewedRowErrors(row) {
  return [
    ...(validSha256(row.sha256) ? [] : [`attachment ID ${row.attachmentId} requires a 64-character hexadecimal sha256`]),
    ...(Number.isFinite(row.bytes) && row.bytes > 0 ? [] : [`attachment ID ${row.attachmentId} requires a positive byte count`]),
    ...(hasText(row.mimeType) ? [] : [`attachment ID ${row.attachmentId} requires a MIME type`]),
    ...(hasText(row.localPath) ? [] : [`attachment ID ${row.attachmentId} requires a local path`]),
    ...(hasText(row.method) ? [] : [`attachment ID ${row.attachmentId} reviewed attachment requires a review method`]),
    ...(hasTextEntry(row.observations) ? [] : [`attachment ID ${row.attachmentId} reviewed attachment requires a substantive observation`]),
    ...(hasContainedEvidenceLocators(row.evidence) ? [] : [`attachment ID ${row.attachmentId} reviewed attachment requires nonempty valid contained evidence locators`]),
  ]
}

function blockedDetailErrors(row) {
  return [
    ...(hasText(row.blockedReason) ? [] : [`attachment ID ${row.attachmentId} blocked review requires blockedReason`]),
    ...(hasText(row.nextRequest) ? [] : [`attachment ID ${row.attachmentId} blocked review requires nextRequest`]),
  ]
}

function archiveErrors(attachment, row) {
  if (!isArchive(attachment)) return []
  if (!Number.isInteger(row.archiveDepth) || row.archiveDepth < 0 || row.archiveDepth > 1) {
    return [`attachment ID ${row.attachmentId} archive review cannot exceed one safe archive level`]
  }
  if (row.downloadStatus === 'downloaded' && row.status === REVIEWED && row.archiveDepth !== 1) {
    return [`attachment ID ${row.attachmentId} successful archive review must inspect one safe archive level`]
  }
  return []
}

function isArchive({ filename = '', mimeType = '' }) {
  return /\.(zip|tar|tgz|gz|7z)$/i.test(filename) || /(?:zip|tar|gzip|7z)/i.test(mimeType)
}

function hasBlockedDetails(row) {
  return hasText(row.blockedReason) && hasText(row.nextRequest)
}

function hasText(value) {
  return typeof value === 'string' && value.trim().length > 0
}

function hasTextEntry(entries) {
  return Array.isArray(entries) && entries.some(hasText)
}

function hasContainedEvidenceLocators(entries) {
  return Array.isArray(entries) && entries.length > 0 && entries.every((entry) => (
    isSubstantiveEvidenceValue(entry)
      && /^(?:ticket\/attachments|analysis|customer-env|inhouse)\/(?:[a-z0-9][a-z0-9._-]*\/)*[a-z0-9][a-z0-9._-]*(?::\d+(?:-\d+)?|#[a-z0-9_.-]+)?$/i.test(entry.trim())
  ))
}

function validSha256(value) {
  return typeof value === 'string' && /^[a-f0-9]{64}$/i.test(value)
}
