// Capability slug/article resolution — split out of spineResolverInputs.mjs
// (which remains the composition root, calling resolveCapabilitySlug and
// capabilityArticleCandidatePath from here inside readSpineContractInputs,
// and re-exporting every name here for decisionContext.mjs, which imports
// resolveCapabilityMatrixPaths/resolveCapabilitySlug from the
// spineResolverInputs.mjs facade).
import { access } from 'node:fs/promises'
import { join } from 'node:path'
import { getSkillRoot } from '../workflowState/runStateIO.mjs'
import { capabilityAssociationMatchesDecision } from '../featureRouting/featureTypeRouting.mjs'

// Pure: knowledge-dir resolution — env override, else repo-root knowledge/ (OQ-G).
// getSkillRoot() resolves to skills/qa-plan-orchestrator, so ../../knowledge is repo root.
export function resolveKnowledgeDir(env = process.env) {
  return env.KNOWLEDGE_DIR || join(getSkillRoot(), '..', '..', 'knowledge')
}

// Pure: slug -> knowledge/domain/<slug>.md candidate path (null when no slug).
export function capabilityArticleCandidatePath(slug, knowledgeDir) {
  if (!slug) return null
  return join(knowledgeDir, 'domain', `${slug}.md`)
}

// Pure (Gap 2 / ADR 0019's deferred note, closed): the capability slug follows
// the DECIDED applicability, never the map entry alone. A correction to a
// not-applicable answer — or to a different legacy reference — makes the
// retained capability_matrix slug INERT (the field itself stays in the shard per
// ADR 0019 merge semantics; it just stops being consumable). Returns the usable
// slug or a typed reason for gating off.
export function resolveCapabilitySlug({ decision, parityMapEntry }) {
  if (!decision || decision.capability_applicability !== 'required') {
    return { slug: null, reason: `capability_applicability "${decision?.capability_applicability ?? 'unconfirmed'}" (feature_type ${decision?.feature_type ?? 'null'}) — capability lane not required` }
  }
  if (!parityMapEntry || !parityMapEntry.capability_matrix) return { slug: null, reason: null }
  if (!capabilityAssociationMatchesDecision(parityMapEntry, decision)) {
    return { slug: null, reason: `capability_matrix "${parityMapEntry.capability_matrix}" is bound to a different legacy reference than the decided one — association-reference-mismatch, article inert until new research re-associates it` }
  }
  return { slug: parityMapEntry.capability_matrix, reason: null }
}

// I/O edge: resolve the DECIDED capability slug to an existing article path.
// Degrades to [] (never throws) when the lane is gated off, or the slug/file is
// absent.
export async function resolveCapabilityMatrixPaths({ decision, parityMapEntry }, env = process.env) {
  const { slug } = resolveCapabilitySlug({ decision, parityMapEntry })
  const candidate = capabilityArticleCandidatePath(slug, resolveKnowledgeDir(env))
  if (!candidate) return []
  try {
    await access(candidate)
    return [candidate]
  } catch {
    return []
  }
}
