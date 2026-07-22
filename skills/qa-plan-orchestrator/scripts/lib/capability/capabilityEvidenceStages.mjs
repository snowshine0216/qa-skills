// Batch 2B split of ensureCapabilityEvidence.mjs: the capability-evidence
// state machine's four stage builders (local / manifest-read / unreachable /
// draft-adopted) plus their I/O path helpers. ensureCapabilityEvidence.mjs
// (the composition root) is the only caller — it owns the discovery-halt and
// fetch-or-degrade decisions that select between these stages; this module
// only builds each stage's result shape.
import { readFile, access } from 'node:fs/promises'
import { join } from 'node:path'
import { readCapabilityMatrixArticle } from './capabilityArticle.mjs'
import { deriveCapabilitySlug } from './capabilityFetchRunner.mjs'
import { persistCapabilityDraft } from './capabilityDraftPersist.mjs'
import { validateCapabilityDraft } from './capabilityDraftGrounding.mjs'
import { resolveKnowledgeDir } from './capabilitySlugResolution.mjs'
import { hashCapabilityReference, normalizeReference } from '../featureRouting/referenceHashing.mjs'

export const fetchRootFor = (runDir, featureId) => join(runDir, 'context', `capability_fetch_${featureId}`)
export const manifestPathFor = (runDir, featureId) => join(runDir, 'context', `capability_fetch_manifest_${featureId}.json`)
export const draftPathFor = (runDir, featureId) => join(runDir, 'context', `capability_matrix_draft_${featureId}.md`)

export async function pathExists(path) {
  try {
    await access(path)
    return true
  } catch {
    return false
  }
}

// I/O edge: local-article stage. A `status: draft` article found through the
// PRE-EXISTING resolveCapabilityMatrixPaths gate (decisionContext was built
// before this ran) is surfaced with the identical pendingReview shape a
// remote draft gets — delta 3 forbids an origin field anywhere.
export async function localStage(decisionContext) {
  const path = decisionContext.capabilityMatrixPaths[0]
  const article = await readCapabilityMatrixArticle(path)
  const pendingReview = article.reviewStatus === 'draft'
    ? { slug: decisionContext.capabilitySlug, path }
    : null
  return { stage: 'local', decisionContext, article, pendingReview, fetchManifestPath: null }
}

// I/O edge: read + JSON.parse an existing manifest without trusting a stale
// read blindly — a corrupt manifest on resume degrades loudly, it never
// silently re-fetches (the plan: "reuses an existing run-local receipt only
// after re-verifying... otherwise invokes the fetch runner exactly once").
export async function readManifestIfPresent(manifestPath) {
  let raw
  try {
    raw = await readFile(manifestPath, 'utf8')
  } catch (error) {
    if (error && error.code === 'ENOENT') return { present: false, ok: true, manifest: null, error: null }
    return { present: true, ok: false, manifest: null, error: `unreadable: ${error.message}` }
  }
  try {
    return { present: true, ok: true, manifest: JSON.parse(raw), error: null }
  } catch (error) {
    return { present: true, ok: false, manifest: null, error: `not valid JSON: ${error.message}` }
  }
}

export function unreachable(decisionContext, diagnostics, fetchManifestPath) {
  return {
    stage: 'unreachable',
    decisionContext,
    article: { readStatus: 'unreachable', reviewStatus: null, stanzas: [], unconfirmed: [], diagnostics, contentHash: null },
    pendingReview: null,
    fetchManifestPath,
  }
}

// I/O edge: validate the resolver-authored draft against the run's OWN
// manifest/artifacts (validateCapabilityDraft re-reads from disk — never a
// caller-supplied object) and, on success, publish it through the ONE
// no-overwrite boundary + shard association. Returns the FRESH map entry —
// never a pre-write snapshot (revision 14).
export async function adoptDraft({ decisionContext, draftPath, fetchManifestPath, fetchRoot, featureId, env }) {
  const draftText = await readFile(draftPath, 'utf8')
  const validated = await validateCapabilityDraft({ draftText, manifestPath: fetchManifestPath, fetchRoot })
  if (!validated.ok) {
    for (const e of validated.errors) console.warn(`[capability-evidence] CAPABILITY_DRAFT_INVALID: ${e.code} ${e.message || ''}`.trim())
    return unreachable(decisionContext, validated.errors, fetchManifestPath)
  }

  const reference = decisionContext.decision.legacy_reference
  const slug = deriveCapabilitySlug(reference)
  const referenceHash = hashCapabilityReference(normalizeReference(reference))
  const persisted = await persistCapabilityDraft({
    draftText: validated.normalizedDraftText,
    slug,
    referenceHash,
    knowledgeDir: resolveKnowledgeDir(env),
    mapDir: decisionContext.mapDir,
    featureId,
  })
  const article = await readCapabilityMatrixArticle(persisted.articlePath)
  return {
    stage: 'draft-adopted',
    decisionContext: { ...decisionContext, mapEntry: persisted.mapEntry },
    article,
    pendingReview: { slug: persisted.slug, path: persisted.articlePath },
    fetchManifestPath,
  }
}
