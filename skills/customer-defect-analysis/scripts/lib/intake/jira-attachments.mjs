export function validateJiraAttachments(snapshot) {
  const attachments = attachmentCollection(snapshot)
  if (attachments.error) return { valid: false, attachments: [], errors: [attachments.error] }
  const errors = attachments.value.flatMap(attachmentErrors)
  return { valid: errors.length === 0, attachments: attachments.value.map((attachment) => ({ ...attachment })), errors }
}

export function extractJiraAttachments(snapshot) {
  const result = validateJiraAttachments(snapshot)
  if (!result.valid) throw new Error(`Jira attachment extraction failed: ${result.errors.join('; ')}`)
  return result.attachments
}

function attachmentCollection(snapshot) {
  const direct = snapshot?.fields
  const wrapped = snapshot?.issue?.fields
  const hasDirect = hasAttachmentField(direct)
  const hasWrapped = hasAttachmentField(wrapped)
  const fields = hasDirect ? direct : hasWrapped ? wrapped : null
  if (!fields) return { error: 'Jira snapshot must contain fields.attachment or issue.fields.attachment' }
  if (!Array.isArray(fields.attachment)) return { error: 'Jira attachment collection must be an array' }
  if (hasDirect && hasWrapped && (!Array.isArray(wrapped.attachment) || !sameAttachments(direct.attachment, wrapped.attachment))) {
    return { error: 'direct and wrapped Jira attachment arrays conflict' }
  }
  return { value: fields.attachment }
}

function sameAttachments(first, second) {
  return JSON.stringify(canonical(first)) === JSON.stringify(canonical(second))
}

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical)
  if (!value || typeof value !== 'object') return value
  return Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonical(value[key])]))
}

function hasAttachmentField(value) {
  return value && typeof value === 'object' && Object.hasOwn(value, 'attachment')
}

function attachmentErrors(attachment, index) {
  if (!attachment || typeof attachment !== 'object' || Array.isArray(attachment)) {
    return [`Jira attachment at index ${index} must be an object`]
  }
  return [
    ...(hasText(attachment.id) ? [] : [`Jira attachment at index ${index} requires a non-empty id`]),
    ...(hasText(attachment.filename) ? [] : [`Jira attachment at index ${index} requires a non-empty filename`]),
  ]
}

function hasText(value) {
  return (typeof value === 'string' || typeof value === 'number') && String(value).trim().length > 0
}
