// Task 5 (docs/2026-07-17-capability-evidence-acquisition/plan.md, CONTROLLER
// ADDENDUM): blocker #1 — nothing ever SEARCHES for an existing
// capability-matrix article. A feature could only use one if a human
// hand-wrote its slug into the parity-map shard. This module PROPOSES a
// candidate from the knowledge catalog and NEVER binds it —
// ensureCapabilityEvidence.mjs halts on a proposal; decisionContext.mjs is
// the only place a confirmation (the declaration channel's new
// `capability_matrix=<slug>` field) turns into a real
// associateCapabilityArticle() write (parityMapStore.mjs's "ONLY association
// writer"). No auto-bind, ever — a fuzzy match silently installing a real
// capability_reference_hash is the exact failure that hash exists to
// prevent.
//
// Deterministic + offline: no network, no clock, no randomness. The scorer
// (scoreCapabilityCandidates / proposeCapabilityCandidate) is PURE — callers
// pass an already-loaded catalog `entries` array. loadCatalogEntries /
// discoverCapabilityCandidate are the I/O edges (a read-only _catalog.json
// parse).
//
// Batch 2B decomposition: the operator-rejection / already-bound exclusion
// set and the typed halt now live in their own pure leaves —
// capabilityDiscoveryRejections.mjs and capabilityDiscoveryHalt.mjs
// respectively, both re-exported below so existing import paths keep
// working (facade removal is Batch 9). The scorer stays HERE rather than in
// a fourth leaf: this module already sits inside a pre-existing, baselined
// import cycle (this file is reachable from runPhase.mjs via
// refine.mjs/ensureCapabilityEvidence.mjs, and reaches back to
// featureKeywordBag.mjs, which dynamically imports runPhase.mjs) —
// see test-support/qpo-ratchet/baseline.json's recorded cycle. Moving the
// scorer's featureKeywordBag.mjs dependency to a new module would add that
// module as a NEW member of the SAME cycle (the ratchet diffs cycles by
// exact membership, so adding a member reads as a brand-new cycle, not as
// "the existing one, unchanged"). Keeping the scorer here avoids growing
// that pre-existing cycle without touching runPhase.mjs/featureKeywordBag.mjs,
// which are out of this batch's scope.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tokenize, countOverlap } from '../../../../strategy-knowledge/scripts/lib/retrieval/tokenBagOverlap.mjs'
import { isCapabilityMatrixEntry } from '../../../../strategy-knowledge/scripts/lib/capability-guard/capabilityMatrixGuard.mjs'
import { applyKeywordHygiene } from '../xfAudit/featureKeywordBag.mjs'
import { resolveKnowledgeDir } from './capabilitySlugResolution.mjs'
import { isSafeCapabilitySlug } from '../featureRouting/referenceHashing.mjs'
import { rejectedSlugsFor, excludedSlugsFor } from './capabilityDiscoveryRejections.mjs'
import { CapabilityDiscoveryHalt, renderCapabilityDiscoveryHalt } from './capabilityDiscoveryHalt.mjs'

export { rejectedSlugsFor, excludedSlugsFor, CapabilityDiscoveryHalt, renderCapabilityDiscoveryHalt }

// ---- confidence: TWO independent mechanisms, both load-bearing ----------
//
// Score = |overlap(reference, candidate)| / min(|reference|, |candidate|) —
// the overlap coefficient, a CONTAINMENT test bounded [0,1]. A ratio alone is
// scale-free and cannot see how MUCH evidence backs it: with min()
// normalization a 2-token reference only ever scores 0.0/0.5/1.0, so a 0.75
// threshold degenerates to "both tokens matched". Verified against the real
// corpus entry (capability-matrix-advanced-sort) — every one of these drew a
// MAXIMUM-confidence (false-positive) proposal at ratio-only scoring:
// "Metric Editor" / "Column Axis" / "Parity Report", each 1.00 at overlap 2.
// So confidence needs BOTH a ratio floor AND an absolute-evidence floor:
//   * The RATIO carries LONG references — "Developer Report Editor > Data >
//     Sorting" (5 tokens, 3 corroborated) scores 0.60 and is rejected by the
//     threshold alone.
//   * The FLOOR carries SHORT references, where the ratio degenerates to
//     containment (the three false positives above).
// The near-tie refusal below is NOT a mitigation for either: the real corpus
// has exactly ONE capability-matrix entry, so it is unreachable against real
// data — it only fires on a multi-entry corpus.
export const CANDIDATE_SCORE_THRESHOLD = 0.75

// The absolute-evidence floor: how many DISTINCT reference tokens a candidate
// must corroborate, independent of the ratio. 3 is derived, not tuned:
//   * From BELOW: "Report Editor sorting" (3 tokens, all 3 corroborated) is a
//     REQUIRED positive, so the floor cannot exceed 3.
//   * From ABOVE: the three false positives above are 2-token references
//     with both tokens corroborated, so the floor must exceed 2.
// 2 < floor <= 3 leaves exactly one integer.
// HONEST LIMIT: validated only at those pinned points (the real corpus has
// ONE entry) — a 3-token reference sharing 3 incidental tokens would still
// propose. Revisit once more capability-matrix articles exist.
export const MIN_OVERLAP_TOKEN_COUNT = 3

// When the best and second-best candidates' scores are within this margin,
// the scorer refuses to guess which is right. Unreachable on a single-entry
// corpus (see above).
export const NEAR_TIE_MARGIN = 0.15

// Design decision 1: score TITLE + TAGS, never `search_text` — search_text
// interpolates unbounded body prose, so any ratio normalized against it would
// reward/punish a candidate for verbosity, not relevance (this suite pins a
// huge-search_text fixture that must never move the score). title+tags is
// short and hand-curated, at the same granularity a short legacy_reference
// should be compared against — the same reasoning featureKeywordBag.mjs
// applies to curated Jira labels/components over raw prose.
function candidateTokens(entry) {
  const tagText = Array.isArray(entry.tags) ? entry.tags.join(' ') : ''
  return new Set(applyKeywordHygiene([...tokenize(`${entry.title || ''} ${tagText}`)]))
}

function referenceTokenSet(referenceText) {
  return new Set(applyKeywordHygiene([...tokenize(referenceText)]))
}

// Pure: score every capability-matrix-tagged, non-deprecated catalog entry
// against `referenceText`, sorted best-first (ties broken by slug for a
// fully deterministic order). isCapabilityMatrixEntry is the SAME guard
// commit d65b4497's incident exists to enforce everywhere a capability-
// matrix article is selected automatically (capabilityMatrixGuard.mjs).
//
// Design decision 4: `status: draft` entries ARE scored/proposable — the
// only real corpus entry is draft, and drafts are already legitimate
// (pending-review) evidence elsewhere in this pipeline
// (ensureCapabilityEvidence.mjs's localStage); `deprecated` entries are
// excluded (mirrors wikiRetrieval.mjs's default).
// `rejectedSlugs` is filtered out HERE rather than in
// proposeCapabilityCandidate so a rejected article cannot linger in `scored`
// as a phantom near-tie competitor.
//
// isSafeCapabilitySlug guards the slug (round 2 minor): isCapabilityMatrixEntry
// only inspects `tags`, so a tagged-but-slugless or malformed-slug entry used
// to reach the `a.slug.localeCompare(b.slug)` tie-break and throw a TypeError
// on a tied score. Dropping it here is crash-safe and semantically right — an
// unusable slug can never resolve to a real article downstream anyway.
export function scoreCapabilityCandidates(referenceText, entries, rejectedSlugs = new Set()) {
  const referenceTokens = referenceTokenSet(referenceText)
  return (Array.isArray(entries) ? entries : [])
    .filter((entry) => entry && isCapabilityMatrixEntry(entry) && entry.status !== 'deprecated')
    .filter((entry) => isSafeCapabilitySlug(entry.slug) && !rejectedSlugs.has(entry.slug))
    .map((entry) => {
      const tokens = candidateTokens(entry)
      const overlap = countOverlap(referenceTokens, tokens)
      const denom = Math.min(referenceTokens.size, tokens.size)
      const score = denom === 0 ? 0 : overlap / denom
      return { slug: entry.slug, title: entry.title, status: entry.status, score, overlap }
    })
    .sort((a, b) => b.score - a.score || a.slug.localeCompare(b.slug))
}

// Pure: apply the threshold + minimum-overlap floor + near-tie refusal.
// Returns { proposal, scored } — `proposal` is null whenever the scorer is
// not confident (no candidate, below threshold, too few shared tokens, or a
// near-tie against the runner-up).
export function proposeCapabilityCandidate(referenceText, entries, rejectedSlugs = new Set()) {
  const scored = scoreCapabilityCandidates(referenceText, entries, rejectedSlugs)
  const [top, second] = scored
  if (!top || top.score < CANDIDATE_SCORE_THRESHOLD || top.overlap < MIN_OVERLAP_TOKEN_COUNT) {
    return { proposal: null, scored }
  }
  if (second && (top.score - second.score) < NEAR_TIE_MARGIN) {
    return { proposal: null, scored }
  }
  return { proposal: top, scored }
}

// I/O edge: read-only <knowledgeDir>/_catalog.json parse. A missing catalog
// (fresh install, gitignored) or malformed JSON degrades to "nothing to
// propose" (never crashes a run merely because discovery couldn't run) —
// discovery is best-effort and the pre-existing fetch lane is the fallback.
// Mirrors the degrade-loudly-not-silently pattern spineResolverInputs.mjs's
// readOptional / ensureCapabilityEvidence.mjs's readManifestIfPresent use.
export async function loadCatalogEntries(knowledgeDir) {
  const catalogPath = join(knowledgeDir, '_catalog.json')
  let raw
  try {
    raw = await readFile(catalogPath, 'utf8')
  } catch (err) {
    if (err && err.code === 'ENOENT') return []
    console.warn(`[capability-discovery] ${catalogPath} unreadable (${err.message}) — discovery skipped, degrading to no candidate`)
    return []
  }
  try {
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed?.entries) ? parsed.entries : []
  } catch (err) {
    console.warn(`[capability-discovery] ${catalogPath} is not valid JSON (${err.message}) — discovery skipped, degrading to no candidate`)
    return []
  }
}

// I/O edge: the discovery ATTEMPT ensureCapabilityEvidence makes before the
// fetch lane — composes the loader + pure scorer for a resolved decision,
// minus whatever the operator has already rejected for this reference (or
// the slug the shard is already bound to). Returns the proposed candidate or
// null; never associates anything, never mutates the shard or the catalog.
//
// Takes ONE options object (never positional args) — `mapEntry` is optional
// and absent means "no rejections recorded".
export async function discoverCapabilityCandidate({ decision, mapEntry = null, env = process.env } = {}) {
  const reference = decision?.legacy_reference
  if (!reference) return null
  const entries = await loadCatalogEntries(resolveKnowledgeDir(env))
  return proposeCapabilityCandidate(reference, entries, excludedSlugsFor(mapEntry, reference)).proposal
}
