// The operator-rejection / already-bound exclusion set for capability
// discovery (Batch 2B split of capabilityDiscovery.mjs; round 2, Important 1
// / Minor 4 of Task 5, docs/2026-07-17-capability-evidence-acquisition/
// plan.md). Both exports here are PURE — no I/O, no mutation.
import { hashCapabilityReference, isSafeCapabilitySlug } from '../featureRouting/referenceHashing.mjs'

// Pure: the slugs an operator has explicitly REJECTED for THIS legacy
// reference. Rejections are reference-hash-bound exactly like an association's
// capability_reference_hash is (and via the SAME hashCapabilityReference, so
// case/whitespace drift can neither resurrect nor orphan one): "slug X is the
// wrong article for reference A" says nothing about reference B, so an A->B
// correction must re-ask rather than silently inherit the old answer.
//
// Fails OPEN, not closed, and deliberately: a malformed rejections field
// degrades to "nothing rejected", which at worst re-proposes an article the
// operator already declined (they simply reject it again — annoying, never
// wrong). Failing closed would silently suppress proposals, which is the
// direction that loses evidence.
export function rejectedSlugsFor(mapEntry, reference) {
  const rows = mapEntry?.capability_discovery_rejections
  if (!Array.isArray(rows)) return new Set()
  const hash = hashCapabilityReference(reference)
  return new Set(
    rows
      .filter((r) => r && isSafeCapabilitySlug(r.slug) && r.reference_hash === hash)
      .map((r) => r.slug),
  )
}

// Pure (Minor 4, final-whole-branch-review fix): the FULL slug-exclusion set
// for discovery — an operator REJECTION (rejectedSlugsFor above) union the
// slug the shard is ALREADY bound to (mapEntry.capability_matrix), if any.
//
// Before this fix, scoreCapabilityCandidates filtered rejectedSlugs but never
// consulted the existing binding. If that binding's article ever becomes
// unresolvable (the catalog entry survives but the article body is missing
// or deleted on disk — a catalog/disk drift, narrow but real), every
// subsequent run re-proposes the SAME slug the feature is already bound to.
// ACCEPT is then a no-op (associateCapabilityArticle re-writing an identical
// binding, never clearing whatever made the article unresolvable), so the
// halt is escapable only via REJECT — never by its own "correct" answer.
// Proposing an article a feature is already bound to is never useful
// regardless of why, so it is excluded unconditionally here, not gated on
// detecting the narrow unresolvable-article case.
//
// Never mutates rejectedSlugsFor's returned Set (that function already
// returns a fresh one per call, but building a NEW Set via spread here keeps
// this function's own contract — "returns a fresh exclusion set" — true by
// construction rather than by relying on a callee's freshness).
export function excludedSlugsFor(mapEntry, reference) {
  const rejected = rejectedSlugsFor(mapEntry, reference)
  const bound = mapEntry?.capability_matrix
  const boundSlugs = bound && isSafeCapabilitySlug(bound) ? [bound] : []
  return new Set([...rejected, ...boundSlugs])
}
