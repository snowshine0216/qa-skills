// The ONE decision I/O edge shared by fresh phase 2.5 and refine (revision 13 /
// Item 2). Resolving the decision in one place is what stops the two legs from
// drifting apart — Gap 2 existed precisely because refine.mjs:515 and
// runPhase2_5.mjs:92 each reached for the map entry on their own.
//
// It NEVER returns an undecided/incomplete context: callers get either
// { ok: true, ... } or { ok: false, haltText } and stop. Fresh exits 5; refine
// retains the prior spine and exits 5.
import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { resolveFeatureDecision, validateDecisionCompleteness } from './featureTypeRouting.mjs'
import { renderDecisionHalt, selfHealFromTask } from './routingHalt.mjs'
import { resolveParityMapDir, readParityShard, persistFeatureDecision } from './parityMapStore.mjs'
import { resolveCapabilityMatrixPaths, resolveCapabilitySlug } from './spineResolverInputs.mjs'

// The declaration channel is env-only (run.sh --feature-type -> FQPO_FEATURE_TYPE).
// Free prose NEVER decides: Gap 1's root cause was feeding
// task.raw_user_request_text into an unanchored substring matcher.
export const readDeclaration = (env = process.env) => String(env.FQPO_FEATURE_TYPE || '').trim()

// Decisions that came from the operator (or were healed out of task state) are
// persisted so the next run auto-decides. A map-sourced decision is already on
// disk — re-persisting it would be a no-op write.
const PERSISTABLE_SOURCES = ['operator-declaration', 'task-preserved']

export async function resolveDecisionContext({ featureId, task = {}, declaration, env = process.env, allowTaskSelfHeal = false }) {
  const mapDir = resolveParityMapDir(env)
  const declared = declaration ?? readDeclaration(env)
  // Corrupt persisted answers THROW here (parityMapStore fails closed) — they
  // must never degrade to "unmapped", which would silently re-ask or re-decide.
  const mapEntry = await readParityShard(mapDir, featureId)

  let decision = resolveFeatureDecision({ declaration: declared, mapEntry })
  if (!decision.decided && allowTaskSelfHeal) {
    decision = selfHealFromTask(task, mapEntry)
  }

  const completeness = validateDecisionCompleteness({ decision, mapEntry })
  if (!decision.decided || !completeness.ok) {
    return {
      ok: false,
      haltText: renderDecisionHalt({ featureId, diagnostics: [...(decision.diagnostics || []), ...completeness.errors] }),
    }
  }

  // Completeness was checked BEFORE persistence: a `required` answer has either a
  // reference-matching mapped article or a non-empty new reference, so a
  // null-reference correction can never erase the old reference here.
  const committedEntry = PERSISTABLE_SOURCES.includes(decision.source)
    ? await persistFeatureDecision(mapDir, featureId, {
      feature_type: decision.feature_type,
      legacy_reference: decision.legacy_reference,
      capability_applicability: decision.capability_applicability,
    })
    : mapEntry

  const { slug: capabilitySlug, reason: capabilityGatedReason } = resolveCapabilitySlug({ decision, parityMapEntry: committedEntry })
  const capabilityMatrixPaths = await resolveCapabilityMatrixPaths({ decision, parityMapEntry: committedEntry }, env)

  return { ok: true, mapDir, mapEntry: committedEntry, decision, capabilitySlug, capabilityGatedReason, capabilityMatrixPaths }
}

// I/O edge (revision 25): the capability LIFECYCLE fingerprint — a stable hash
// over the complete decision, the association binding, and the resolved article's
// exact bytes (which carry its `status:`, so a draft->reviewed promotion changes
// this hash). Refine folds it into the no-op fingerprint so a promotion,
// demotion, or article edit can never be hidden behind an unchanged evidence-hash
// set and silently return REFINE_NOOP.
export async function buildCapabilityLifecycleFingerprint({ decisionContext }) {
  const { decision, mapEntry, capabilitySlug, capabilityMatrixPaths } = decisionContext
  const articleBytes = await Promise.all((capabilityMatrixPaths || []).map(async (p) => {
    try {
      return `${p}:${createHash('sha256').update(await readFile(p)).digest('hex')}`
    } catch (err) {
      // An article that vanished IS a lifecycle change — record the absence
      // rather than silently hashing nothing.
      return `${p}:absent(${err.code || 'ERR'})`
    }
  }))
  const material = JSON.stringify({
    feature_type: decision.feature_type,
    capability_applicability: decision.capability_applicability,
    legacy_reference: decision.legacy_reference,
    capability_matrix: mapEntry?.capability_matrix ?? null,
    capability_reference_hash: mapEntry?.capability_reference_hash ?? null,
    usable_slug: capabilitySlug,
    articles: articleBytes.sort(),
  })
  return createHash('sha256').update(material).digest('hex')
}

// Informational notices the orchestrator prints once per run. A stale slug under
// a non-required decision is inert by construction (not an error); a REQUIRED
// reference mismatch is louder — it means the retained article is inert and the
// remote research lane must run.
export function capabilityStaleNotices({ featureId, decision, mapEntry }) {
  const slug = mapEntry && mapEntry.capability_matrix
  if (!slug) return []
  if (decision.capability_applicability !== 'required') {
    return [`PARITY_MAP_STALE_CAPABILITY_SLUG: ${featureId} retains capability_matrix "${slug}" but capability_applicability is "${decision.capability_applicability}" — the slug is inert this run (retained per ADR 0019 merge semantics).`]
  }
  const { slug: usable } = resolveCapabilitySlug({ decision, parityMapEntry: mapEntry })
  if (usable) return []
  return [`PARITY_MAP_CAPABILITY_REFERENCE_MISMATCH: ${featureId} retains capability_matrix "${slug}" bound to reference hash ${String(mapEntry.capability_reference_hash ?? 'none').slice(0, 8)}…, but the decided legacy_reference hashes differently — the stale article is NOT injected; new research must re-associate it.`]
}
