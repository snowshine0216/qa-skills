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
// parse); renderCapabilityDiscoveryHalt is pure.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tokenize, countOverlap } from '../../../strategy-knowledge/scripts/lib/tokenBagOverlap.mjs'
import { isCapabilityMatrixEntry } from '../../../strategy-knowledge/scripts/lib/capabilityMatrixGuard.mjs'
import { applyKeywordHygiene } from './featureKeywordBag.mjs'
import { resolveKnowledgeDir } from './spineResolverInputs.mjs'
import { hashCapabilityReference, isSafeCapabilitySlug } from './featureTypeRouting.mjs'

// ---- confidence: TWO independent mechanisms, both load-bearing ----------
//
// Score = |overlap(reference, candidate)| / min(|reference|, |candidate|)
// (the overlap coefficient / Szymkiewicz–Simpson coefficient — bounded
// [0,1]). Read honestly, this is a CONTAINMENT test: "is the smaller token
// set corroborated by the larger one?"
//
// A ratio is scale-free, and that is precisely its weakness — it cannot see
// how MUCH evidence backs it. Round 1 shipped the ratio plus a 2-token floor
// and was wrong for exactly that reason: with min() normalization a 2-token
// reference can only ever score 0.0, 0.5, or 1.0, so a 0.75 threshold
// degenerates to "both tokens matched" and never discriminates. Verified
// against the REAL corpus entry (capability-matrix-advanced-sort) before the
// fix — every one of these drew a MAXIMUM-confidence proposal, and none is
// the Advanced Sort capability:
//
//     "Metric Editor"   score 1.00 overlap 2   -> PROPOSED (false positive)
//     "Column Axis"     score 1.00 overlap 2   -> PROPOSED (false positive)
//     "Parity Report"   score 1.00 overlap 2   -> PROPOSED (false positive)
//
// So confidence needs BOTH a ratio floor AND an absolute-evidence floor.
// Neither alone suffices, and each is independently pinned by a test:
//
//   * The RATIO carries LONG references. Verified: "Developer Report Editor >
//     Data > Sorting" (5 tokens, 3 corroborated) scores 0.60 and is rejected
//     by the threshold ALONE — it clears the overlap floor.
//   * The FLOOR carries SHORT references, where the ratio degenerates to
//     containment and stops discriminating (the three cases above).
//
// NOT a mitigation, stated explicitly so nobody mistakes it for one: the
// near-tie refusal below cannot help here. The real corpus has exactly ONE
// capability-matrix entry, so `second` is always undefined and that branch is
// unreachable against real data. It only ever fires on a multi-entry corpus.
export const CANDIDATE_SCORE_THRESHOLD = 0.75

// The absolute-evidence floor: how many DISTINCT reference tokens a candidate
// must corroborate before it is eligible at all, independent of the ratio.
//
// 3 is not tuned — it is the ONLY value consistent with the two authoritative
// constraint sets that exist, which pin it from both sides:
//
//   * From BELOW: the task brief pins "Report Editor sorting" (3 tokens, all
//     3 corroborated) as a REQUIRED positive. So the floor cannot exceed 3.
//   * From ABOVE: the three verified false positives above are all 2-token
//     references with both tokens corroborated. So the floor must exceed 2.
//
// 2 < floor <= 3 leaves exactly one integer. There is no free parameter left
// to tune, which is the point — the number is derived, not chosen.
//
// HONEST LIMIT: the real corpus has ONE entry, so this is validated only at
// those pinned points. It does NOT establish that 3 tokens is "enough
// evidence" in general — a 3-token reference sharing 3 incidental tokens
// would still propose. Revisit against real discovery outcomes once more
// capability-matrix articles exist; do not treat 3 as empirically optimal.
export const MIN_OVERLAP_TOKEN_COUNT = 3

// When the best and second-best candidates' scores are within this margin,
// the scorer is not confident which one is right — propose NEITHER rather
// than guess. The "no auto-bind" constraint extends to "don't even propose
// a coin flip." Unreachable on a single-entry corpus (see above).
export const NEAR_TIE_MARGIN = 0.15

// ---- design decision 1: score TITLE + TAGS, never `search_text` --------
//
// search_text interpolates the full body prose, whose length is unbounded
// and article-specific — any ratio normalized against it would reward or
// punish a candidate for how VERBOSE its body happens to be, not for
// relevance (a real risk: this suite pins a huge-search_text fixture that
// must never move the score). title+tags is short and hand-curated — it
// answers "what is this article about" at exactly the granularity a short
// legacy_reference like "Report Editor sorting" should be compared
// against, the same reasoning featureKeywordBag.mjs already applies to
// curated Jira labels/components over raw prose.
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
// Design decision 4: `status: draft` entries ARE scored/proposable. The
// only real corpus entry is draft, and drafts are already legitimate
// (pending-review) evidence elsewhere in this pipeline
// (ensureCapabilityEvidence.mjs's localStage) — discovery proposing one is
// not promotion, it is still gated behind an explicit operator
// confirmation. `deprecated` entries are excluded (mirrors
// wikiRetrieval.mjs's default).
// `rejectedSlugs` (a Set) is filtered out HERE rather than in
// proposeCapabilityCandidate so a rejected article cannot linger in `scored`
// and act as a phantom near-tie competitor against a legitimate candidate.
// An operator's rejection removes the article from consideration entirely.
//
// isSafeCapabilitySlug guards the slug (round 2 minor): isCapabilityMatrixEntry
// only inspects `tags` (capabilityMatrixGuard.mjs), so a tagged-but-slugless
// or malformed-slug entry survives that guard and used to reach the
// `a.slug.localeCompare(b.slug)` tie-break and throw a TypeError whenever two
// scores tied. A slug that cannot name an article is unusable downstream
// anyway — capabilityArticleCandidatePath would resolve it to nonsense — so
// dropping it here is both crash-safe and semantically right. Malformed JSON
// was already pinned; a malformed ENTRY now is too.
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

// Pure: apply the threshold + minimum-overlap floor + near-tie refusal.
// Returns { proposal, scored } — `proposal` is null whenever the scorer is
// not confident (no candidate, below threshold, too few shared tokens, or a
// near-tie against the runner-up). Design decision 3: a near-tie is any gap
// under NEAR_TIE_MARGIN between the top two scores, once the top candidate
// has already cleared the threshold/floor — the scorer refuses to guess
// which of two plausible articles is the right one.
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
// discovery is best-effort and the pre-existing fetch lane is the fallback,
// exactly as it was before this module existed. Mirrors the
// degrade-loudly-not-silently pattern spineResolverInputs.mjs's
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
// minus whatever the operator has already rejected for this reference.
// Returns the proposed candidate or null; never associates anything, never
// mutates the shard or the catalog.
//
// Takes ONE options object (never positional args) — `mapEntry` is optional
// and absent means "no rejections recorded".
export async function discoverCapabilityCandidate({ decision, mapEntry = null, env = process.env } = {}) {
  const reference = decision?.legacy_reference
  if (!reference) return null
  const entries = await loadCatalogEntries(resolveKnowledgeDir(env))
  return proposeCapabilityCandidate(reference, entries, excludedSlugsFor(mapEntry, reference)).proposal
}

// Typed identity for the discovery halt (final-whole-branch-review fix,
// docs/2026-07-17-capability-evidence-acquisition/plan.md). Before this class
// existed, ensureCapabilityEvidence.mjs threw a plain `Error` here — which
// meant `prepareRefineCapabilityEvidence`'s catch (refine.mjs) could not tell
// this halt (a control-flow ASK, never a failure) apart from a genuine
// capability-evidence FAILURE, and silently demoted it to a
// CAPABILITY_EVIDENCE_PREPARE_FAILED warning + stale-degrade instead of
// re-throwing it. `instanceof CapabilityDiscoveryHalt` is what lets that
// catch re-throw this one case alongside OrchestratorSpawnSignal without
// weakening the catch's genuine-failure degrade policy for everything else.
// Deliberately still an ordinary, code-less `Error` subclass — SKILL.md's
// exit-code table documents this halt as "intentionally not its own code"
// (falls into the generic exit-1 bucket on every leg), and that stays true:
// this class exists for `instanceof` control flow, not to mint a new exit
// code.
export class CapabilityDiscoveryHalt extends Error {
  constructor(message) {
    super(message)
    this.name = 'CapabilityDiscoveryHalt'
  }
}

// Pure: the halt text ensureCapabilityEvidence throws on a proposal. Mirrors
// routingHalt.mjs's renderDecisionHalt shape (HALT_*/PHASE/FEATURE/REASON/
// NEXT_ACTION) — the established UX, not a new one. Both branches reuse the
// SAME declaration channel/grammar renderDecisionHalt already documents.
//
// ROUND 2 (Important 1): this text previously told operators that a
// declaration "that omits capability_matrix" would fall through to the
// research lane. It did not — capability_matrix never enters the `decision`
// object, so an identical declaration produced an identical proposal and the
// SAME halt, forever (reproduced: three consecutive attempts, three identical
// halts). There was no way to reject a proposal while keeping
// capability_applicability=required and a correct legacy_reference. Both
// branches below are now real, and each is pinned by a test — a NEXT_ACTION
// that provably cannot work is worse than none, because it burns operator
// trust in every other halt this system prints.
//
// `mode` ('fresh' | 'refine', final-whole-branch-review fix): the re-entry
// command differs by leg and naming the wrong one IS this plan's signature
// bug class (the original permanent wedge; Task 5's own discovery halt before
// its confirm/reject channel existed; Task 6's --resume). Verified, not
// assumed: run.sh's `--refine <KEY>` branch is a separate VERB with its own
// flag parser that has NO `--resume` option at all (mutually exclusive with
// the phase-pipeline branch that owns --resume) — so telling a --refine
// operator "then --resume" is a NEXT_ACTION that cannot be followed. On the
// refine leg the correct re-entry is re-running `--refine <KEY>` itself
// (optionally with --feature-type in the SAME invocation, exactly as
// REQUIRED_CONSUMPTION_NEXT_ACTION's sibling text already does for that
// gate). Defaults to 'fresh' so every existing caller/test that omits `mode`
// keeps the pre-existing (correct, for that leg) --resume wording.
export function renderCapabilityDiscoveryHalt({ featureId, decision, candidate, mode = 'fresh' }) {
  const d = decision || {}
  const base = `feature_type=${d.feature_type ?? '<type>'} legacy_reference=${d.legacy_reference ?? '<surface>'} capability_applicability=required`
  const isRefine = mode === 'refine'
  const reentry = isRefine ? `--refine ${featureId}` : '--resume'
  const acceptFlag = `--feature-type "${base} capability_matrix=${candidate.slug}"`
  const rejectFlag = `--feature-type "${base} capability_matrix_rejected=${candidate.slug}"`
  const acceptCmd = isRefine ? `${reentry} ${acceptFlag}` : acceptFlag
  const rejectCmd = isRefine ? `${reentry} ${rejectFlag}` : rejectFlag
  return [
    'HALT_CAPABILITY_DISCOVERY_PROPOSED',
    `PHASE: ${isRefine ? 'refine' : 'phase2_5'}`,
    `FEATURE: ${featureId}`,
    'REASON: an existing knowledge-base capability-matrix article scores above the discovery threshold',
    "  against this feature's legacy_reference. Discovery only PROPOSES — it never binds a capability",
    '  article on its own (a fuzzy match silently installing a real capability_reference_hash is the',
    '  exact failure that hash exists to prevent).',
    `  candidate: ${candidate.slug} (score ${candidate.score.toFixed(2)}, status ${candidate.status}, title "${candidate.title}")`,
    `  legacy_reference: ${d.legacy_reference ?? 'null'}`,
    `NEXT_ACTION: ACCEPT or REJECT this candidate, then ${reentry}. Nothing is written until you do.`,
    '  ACCEPT — the candidate is the right article for this legacy surface:',
    `    ${acceptCmd}`,
    '    Persists capability_matrix (+ its reference hash) to the parity-map shard through the SAME',
    '    association writer the remote-research lane uses (parityMapStore.associateCapabilityArticle).',
    '  REJECT — the candidate is NOT the right article; research this surface instead:',
    `    ${rejectCmd}`,
    '    Records the rejection on the shard (bound to THIS legacy_reference) and falls through to the',
    `    remote-research lane. It binds nothing and writes no capability_reference_hash. The rejection`,
    `    persists, so subsequent ${reentry} runs do not re-ask; correcting legacy_reference later`,
    '    re-asks deliberately, because a rejection answers only for the reference it was made against.',
    '  Both answers keep capability_applicability=required. Do NOT declare not-applicable to escape a',
    '  wrong candidate — that field is reserved for an honest disproof that legacy research is needed',
    '  at all, and it would gate off the capability lane entirely rather than research this surface.',
  ].join('\n')
}
