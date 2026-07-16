// Sibling provenance extraction, validation, consumption-based source
// accounting, and the spine-refresh decision table (spec §8, plan Task 14).
// Pure throughout — no fs, no network, no mutation of any input.

// Token forms (spec §8, verbatim):
//   sibling:<page-id>#page
//   sibling:<page-id>#attachment:<attachment-id>@v<version>
// Free-form explanatory text may accompany a token but never replaces it, so
// extraction scans for the pattern anywhere inside the free-text `source`/
// `provenance` string rather than requiring the whole field to be one token.
const TOKEN_SCAN_RE = /sibling:[A-Za-z0-9_-]+#(?:page|attachment:[A-Za-z0-9_-]+@v\d+)/g
const TOKEN_PARSE_RE = /^sibling:([A-Za-z0-9_-]+)#(page|attachment:([A-Za-z0-9_-]+)@v(\d+))$/

function dedupePreserveOrder(items) {
  const seen = new Set()
  const result = []
  for (const item of items) {
    if (seen.has(item)) continue
    seen.add(item)
    result.push(item)
  }
  return result
}

function tokensFromText(text) {
  if (typeof text !== 'string') return []
  return text.match(TOKEN_SCAN_RE) || []
}

// Dimensions/interactions carry the token in `source`; platform-matrix
// entries carry it in `provenance` (spec §8).
export function extractSiblingProvenance(spine) {
  const dimensions = Array.isArray(spine?.dimensions) ? spine.dimensions : []
  const interactions = Array.isArray(spine?.interactions) ? spine.interactions : []
  const platformMatrix = Array.isArray(spine?.platform_matrix) ? spine.platform_matrix : []
  return dedupePreserveOrder([
    ...dimensions.flatMap((d) => tokensFromText(d?.source)),
    ...interactions.flatMap((i) => tokensFromText(i?.source)),
    ...platformMatrix.flatMap((e) => tokensFromText(e?.provenance)),
  ])
}

// A token always targets the *Markdown* artifact (the only kind that ever
// carries a source_token — spec §7): a page token maps directly to the
// `<page-id>#page` artifact_id; an attachment token maps to the
// `...:markdown` artifact_id (never `:binary`).
function parseToken(token) {
  const match = TOKEN_PARSE_RE.exec(token)
  if (!match) return null
  const [, pageId, kindPart, attachmentId, version] = match
  if (kindPart === 'page') return { pageId, artifactId: `${pageId}#page` }
  return { pageId, artifactId: `${pageId}#attachment:${attachmentId}@v${version}:markdown` }
}

// Best-effort classification of *why* an invalid token failed, purely for a
// readable error message — validity itself is decided solely by whether the
// artifact_id is both present in artifacts[] AND named by a selected[] row.
function classifyInvalidToken(pageId, manifest) {
  const rejectedPageIds = new Set((manifest?.rejected || []).map((r) => r.page_id))
  const failurePageIds = new Set((manifest?.failures || []).map((f) => f.page_id).filter(Boolean))
  const selectedPageIds = new Set((manifest?.selected || []).map((s) => s.page_id))
  if (rejectedPageIds.has(pageId)) return 'rejected'
  if (failurePageIds.has(pageId) || selectedPageIds.has(pageId)) return 'failed'
  return 'unknown-or-stale-generation'
}

// Each token must resolve to a selected artifact in the CURRENT manifest
// (spec §8) — an artifact_id that exists in artifacts[] but is not named by
// any selected[] row (rejected/unselected page, or a reference into a stale
// generation the current manifest knows nothing about) is invalid, same as
// an artifact_id that does not exist at all.
export function validateSiblingProvenance({ tokens, manifest }) {
  const errors = []
  const consumed = new Set()
  const artifactsById = new Map((manifest?.artifacts || []).map((a) => [a.artifact_id, a]))
  const selectedArtifactIds = new Set((manifest?.selected || []).flatMap((s) => s.artifact_ids || []))

  for (const token of tokens || []) {
    const parsed = parseToken(token)
    if (!parsed) {
      errors.push({ token, reason: 'malformed' })
      continue
    }
    const row = artifactsById.get(parsed.artifactId)
    if (row && row.status === 'usable' && selectedArtifactIds.has(parsed.artifactId)) {
      consumed.add(parsed.artifactId)
      continue
    }
    errors.push({ token, artifact_id: parsed.artifactId, reason: classifyInvalidToken(parsed.pageId, manifest) })
  }

  return { ok: errors.length === 0, consumedArtifactIds: [...consumed], errors }
}

// Consumption-based source_accounting row (spec §8 — replaces the legacy
// download-success-only accounting). `used` is impossible without at least
// one surviving spine row citing a valid selected sibling artifact, which
// makes acceptance criterion 9 hold structurally: a manifest with
// outcome:'used' but zero consumedArtifactIds still lands on 'empty' here.
// v2 manifests (spec §7) carry no top-level `reason` field — an
// "unreachable" explanation lives in failures[] instead. Joining those
// messages gives a genuinely informative reason without inventing a
// non-spec manifest field; a bare `manifest.reason` (e.g. a hand-built test
// fixture, or a future caller) still wins when present.
function summarizeFailures(failures) {
  const messages = (failures || []).map((f) => f?.message).filter(Boolean)
  return messages.length > 0 ? messages.join('; ') : null
}

export function deriveSiblingSourceAccounting({ manifest, consumedArtifactIds, manifestPath }) {
  const consumed = consumedArtifactIds || []
  const base = { source: 'sibling_plans' }
  if (manifestPath !== undefined) base.evidence = manifestPath

  if (!manifest) {
    return { ...base, outcome: 'not-applicable', reason: 'phase-1 produced no sibling manifest (grandfathered/pre-lane run)' }
  }
  if (manifest.outcome === 'unreachable') {
    const reason = manifest.reason || summarizeFailures(manifest.failures) || 'sibling retrieval reported outcome "unreachable"'
    return { ...base, outcome: 'unreachable', reason }
  }
  if (consumed.length > 0) {
    return { ...base, outcome: 'used' }
  }
  return {
    ...base,
    outcome: 'empty',
    reason: 'sibling retrieval completed but no surviving coverage_spine.json row cited a valid selected sibling artifact',
  }
}

// Spine-refresh decision table (spec §8). Callers only invoke this when a
// spine already exists — "no spine: dispatch the normal resolver" is decided
// by the caller before ever reaching here, with no decision-table entry
// needed. `manifestValid` is an optional named extension (defaulted true) so
// the "malformed current manifest -> fail before dispatch" branch is
// expressible without overloading `manifestDigest` itself as a validity flag.
export function decideSpineSiblingRefresh({ spineDigest, manifestDigest, isGrandfathered, force, refine, manifestValid = true }) {
  if (!manifestValid) return 'fail'
  if (isGrandfathered && !spineDigest) {
    return force || refine ? 'resolve' : 'grandfather'
  }
  if (spineDigest && manifestDigest && spineDigest === manifestDigest) return 'reuse'
  return 'resolve'
}
