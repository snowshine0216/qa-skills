import { extname } from 'node:path'

const XMIND_MEDIA_TYPES = new Set([
  'application/x-xmind',
  'application/vnd.xmind.workbook',
  'application/xmind',
])

const DOCUMENT_MEDIA_TYPES = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'text/plain',
])

const extensionForMedia = mediaType => ({
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/gif': '.gif',
  'application/pdf': '.pdf',
}[mediaType] ?? '.bin')

const containsCredential = title => (
  /(?:[?&]token=|(?:access|auth|api)[_-]?token)/i.test(title)
  || /eyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/.test(title)
)

export function sanitizeAttachmentTitle(title, { attachmentId = 'unknown', mediaType = '' } = {}) {
  const normalized = String(title ?? '').trim()
  if (!containsCredential(normalized)) return normalized || `attachment-${attachmentId}${extensionForMedia(mediaType)}`
  const safeExtension = /^\.[a-z0-9]{1,8}$/i.test(extname(normalized))
    ? extname(normalized).toLowerCase()
    : extensionForMedia(String(mediaType).toLowerCase())
  return `attachment-${attachmentId}${safeExtension}`
}

export function classifyAttachment(attachment) {
  const mediaType = String(attachment.media_type ?? attachment.mediaType ?? '').toLowerCase()
  const title = String(attachment.title ?? '')
  const extension = extname(title.split('?')[0]).toLowerCase()
  if (XMIND_MEDIA_TYPES.has(mediaType) || extension === '.xmind') {
    return { kind: 'xmind', reason: XMIND_MEDIA_TYPES.has(mediaType) ? `mime:${mediaType}` : 'extension:.xmind' }
  }
  if (mediaType.startsWith('image/') || ['.png', '.jpg', '.jpeg', '.gif', '.webp'].includes(extension)) {
    return { kind: 'image', reason: mediaType ? `mime:${mediaType}` : `extension:${extension}` }
  }
  if (DOCUMENT_MEDIA_TYPES.has(mediaType) || ['.pdf', '.doc', '.docx', '.txt'].includes(extension)) {
    return { kind: 'document-file', reason: mediaType ? `mime:${mediaType}` : `extension:${extension}` }
  }
  return { kind: 'other', reason: mediaType ? `unsupported-mime:${mediaType}` : 'unrecognized' }
}

export const sanitizeAttachmentRecord = attachment => ({
  ...attachment,
  title: sanitizeAttachmentTitle(attachment.title, {
    attachmentId: attachment.attachment_id ?? attachment.id,
    mediaType: attachment.media_type ?? attachment.mediaType,
  }),
})
