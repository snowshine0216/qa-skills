// Pure manifest-row builders (spec §7, plan Task 12 split — kept separate so
// manifest.mjs stays under the 200-line guideline). No I/O, no mutation.

// artifact_id grammar (spec §7, verbatim):
//   <page-id>#page
//   <page-id>#attachment:<attachment-id>@v<version>:binary|markdown
export function buildArtifactId({ kind, page_id, attachment_id, attachment_version }) {
  if (kind === 'page-md') return `${page_id}#page`
  const suffix = kind === 'xmind-binary' ? 'binary' : 'markdown'
  return `${page_id}#attachment:${attachment_id}@v${attachment_version}:${suffix}`
}

// source_token forms (spec §8, verbatim) — the artifact_id grammar minus its
// trailing :binary|:markdown discriminator, prefixed "sibling:". Only usable
// Markdown artifacts ever get one (spec §7: "binaries never do").
export function buildSourceToken({ kind, page_id, attachment_id, attachment_version }) {
  if (kind === 'page-md') return `sibling:${page_id}#page`
  return `sibling:${page_id}#attachment:${attachment_id}@v${attachment_version}`
}

export function isUsableMarkdownRow(row) {
  return row?.status === 'usable' && (row?.kind === 'page-md' || row?.kind === 'xmind-md')
}

// Decorates a raw hydration artifact row (kind/page_id/attachment_id/.../path/
// byte_size/sha256/status) with its artifact_id and, for usable Markdown rows
// only, its source_token. Never mutates the input row.
export function decorateArtifactRow(row) {
  const decorated = { ...row, artifact_id: buildArtifactId(row) }
  if (isUsableMarkdownRow(row)) decorated.source_token = buildSourceToken(row)
  return decorated
}

function selectedArtifactIds(decoratedArtifacts, pageId) {
  return decoratedArtifacts.filter((a) => a.page_id === pageId && isUsableMarkdownRow(a)).map((a) => a.artifact_id)
}

// Builds one selected[] row (spec §7 typed contract) from a stage-2 ranked
// candidate plus the already-decorated artifact rows for the whole
// generation. Field order mirrors the spec's typed contract; optional fields
// are only present when the candidate actually carries them.
export function buildSelectedRow(candidate, decoratedArtifacts) {
  const row = { page_id: candidate.page_id }
  if (candidate.page_key !== undefined) row.page_key = candidate.page_key
  row.title = candidate.title
  if (candidate.folder_id !== undefined) row.folder_id = candidate.folder_id
  if (candidate.folder_title !== undefined) row.folder_title = candidate.folder_title
  if (candidate.recency !== undefined) row.recency = candidate.recency
  row.stage1_score = candidate.stage1_score
  row.stage2_score = candidate.stage2_score
  row.score_reasons = candidate.score_reasons || []
  row.artifact_ids = selectedArtifactIds(decoratedArtifacts, candidate.page_id)
  return row
}

export function countUsableArtifacts(decoratedArtifacts) {
  return (decoratedArtifacts || []).filter(isUsableMarkdownRow).length
}
