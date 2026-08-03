const normalized = value => String(value ?? '').trim()

export function featureKeyFromTitle(title, pattern) {
  const match = normalized(title).match(new RegExp(pattern, 'i'))
  return match?.[1]?.toUpperCase() ?? null
}

export function normalizePageRecord(page, featurePattern) {
  const ancestors = (page.ancestorIds ?? page.ancestor_ids ?? []).map(String)
  return {
    page_id: String(page.page_id ?? page.id),
    title: normalized(page.title),
    status: page.status ?? 'current',
    version: page.version ?? null,
    created_at: page.created_at ?? page.createdAt ?? null,
    updated_at: page.updated_at ?? page.updatedAt ?? null,
    ancestor_ids: ancestors,
    parent_id: String(page.parent_id ?? page.parentId ?? ancestors.at(-1) ?? ''),
    webui: page.webui ?? null,
    body_kind: page.body_kind ?? null,
    restricted: page.restricted === true,
    feature_key: featureKeyFromTitle(page.title, featurePattern),
  }
}

export const pageVersionIdentity = page => `${page.page_id}@v${page.version}`

export const attachmentVersionIdentity = attachment => (
  `${String(attachment.id ?? attachment.attachment_id)}@v${attachment.version}`
)

export const sourceArtifactId = ({ sourceId, kind, identity }) => (
  `${sourceId}:${kind}:${identity}`
)
