// Thin I/O orchestrator for QPO Phase 2.5 (coverage-spine resolver, ADR
// 0013/0015/0025). Resolves the two-field feature DECISION (declaration or disk;
// no inference — halts and asks once if undecided) -> dispatches qa-spine-resolver
// via the existing runSingleAgent + OrchestratorSpawnSignal protocol -> hands the
// candidate spine to the shared finalizeSpineContract.mjs pipeline (Item 4.4),
// which merges operator_overrides forward on every regen, sanitizes, expands,
// validates provenance/accounting, and stamps the contract version.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { writeJsonAtomic } from '../../../../lib/json-io.mjs'
import { isPhasePast } from './workflowState/phaseOrder.mjs'
import { loadState, saveState, getSkillRoot } from './workflowState/runStateIO.mjs'
import { runSingleAgent } from './spawnAgents.mjs'
import { readSpineContractInputs, buildSpineResolverPrompt } from './spine/spineResolverInputs.mjs'
import { readCapabilityMatrixArticle } from './capability/capabilityArticle.mjs'
import { resolveDecisionContext, capabilityStaleNotices } from './featureRouting/decisionContext.mjs'
import { finalizeSpineContract } from './spine/finalizeSpineContract.mjs'
import { readCurrentSiblingManifestState, resolveSiblingSpine } from './spine/siblingSpineGate.mjs'
import { deriveCapabilitySlug } from './capability/capabilityFetchRunner.mjs'
import { ensureCapabilityEvidence, resolvedCapabilityMatrixState } from './capability/ensureCapabilityEvidence.mjs'
import { renderCapabilityDraftPrompt, describeCapabilityFetchFailure } from './capability/capabilityDraftPromptRenderer.mjs'
import { resolveCapabilityFetchExecFile, resolveCapabilityFetchConfluenceConfig } from './capability/capabilityFetchEnvPolicy.mjs'
import { makeConfluenceSummarizer } from './capability/capabilityConfluenceSummarizer.mjs'

// Re-exported so the existing import path (`../lib/runPhase2_5.mjs`, pinned by
// validateSpineShape.test.mjs) keeps working — the implementation itself moved
// to spineShapeValidator.mjs (Item 4.4) so finalizeSpineContract.mjs can call
// it without a finalizeSpineContract.mjs <-> runPhase2_5.mjs import cycle.
export { validateSpineShape } from './spine/spineShapeValidator.mjs'

const GATE = 'phase_2_5_coverage_spine'

export async function runPhase2_5(featureId, runDir, env = process.env) {
  const state = await loadState(featureId, runDir)
  const { task } = state
  const rerunRequested = String(task.return_to_phase || '').trim().toLowerCase() === 'phase2_5'
  const wasFinalized = isPhasePast(task.current_phase, GATE)

  if (wasFinalized && !rerunRequested) {
    console.log('PHASE_ALREADY_COMPLETE: phase2_5')
    return
  }

  // The decision gate (ADR 0025, supersedes G4's parity-signal predicate): a
  // feature without a complete decided answer halts BEFORE dispatch, exit 5,
  // modifying nothing, and is asked ONCE EVER — the persisted shard suppresses
  // the next run's halt. There is no finalized/refine bypass: an undecided
  // legacy plan retains its prior spine and halts rather than dispatching on a
  // guess (revision 10). A previously-finalized plan whose answer predates
  // persistence may self-heal, but only from a COMPLETE valid task answer.
  const decisionContext = await resolveDecisionContext({
    featureId, task, env, allowTaskSelfHeal: wasFinalized && rerunRequested,
  })
  if (!decisionContext.ok) {
    console.log(decisionContext.haltText)
    process.exit(5)
  }
  for (const notice of capabilityStaleNotices({ featureId, decision: decisionContext.decision, mapEntry: decisionContext.mapEntry }))
    console.warn(`[phase2.5] ${notice}`)

  // Item 5.3/5.4: when required and no local article resolves yet, prepare
  // (and, on first entry, dispatch) the remote capability-draft lane BEFORE
  // the spine resolver runs, so ITS prompt/citation contract sees the real
  // (possibly freshly adopted) article instead of an empty
  // capabilityMatrixPaths snapshot (revision 14 — never a stale pre-fetch
  // read). `ensureCapabilityEvidence`'s own dispatch-throw propagation
  // (OrchestratorSpawnSignal) is unchanged by this wrapper — it is not caught
  // here, exactly like the existing spine-resolver dispatch below.
  const evidenceState = await prepareCapabilityEvidence({ decisionContext, runDir, featureId, env })
  const { decision, mapEntry, capabilitySlug, capabilityMatrixPaths, pendingReview } = evidenceState

  const spinePath = join(runDir, 'coverage_spine.json')
  const repoRoot = join(getSkillRoot(), '..', '..')

  // Wave F2 (spec §8): read the CURRENT sibling manifest once, before either
  // dispatch branch — the resolver prompt (fresh dispatch) enumerates its
  // selected artifacts, and the digest gate (a pre-existing spine) compares
  // against it. Reading it here does not duplicate readSpineContractInputs'
  // own later read; that one recomputes source_accounting against whatever the
  // spine ends up being, which this manifestState predates.
  const manifestState = await readCurrentSiblingManifestState({ featureId, runDir, repoRoot })

  let spine = await loadExistingSpineOrThrow(spinePath, featureId)
  if (!spine) {
    const prompt = buildSpineResolverPrompt({ featureId, runDir, decision, capabilityMatrixPaths, capabilitySlug, siblingManifest: manifestState.manifest })
    await runSingleAgent(`spine-${featureId}`, prompt, spinePath, { phaseId: 'phase2_5', agentName: 'qa-spine-resolver' })
    // Under SPAWN_BRIDGE=orchestrator this throws OrchestratorSpawnSignal (relayed
    // by runPhaseCli as SPAWN_MANIFEST); control returns here only after --resume.
    spine = await loadExistingSpineOrThrow(spinePath, featureId)
  } else {
    // Spec §8 decision table (reuse/resolve/grandfather/fail) for a spine that
    // already exists — 'resolve' dispatches to an attempt file (never
    // coverage_spine.json directly) and only returns once a provenance-valid
    // attempt is available; 'fail' throws before any dispatch, preserving the
    // existing spine untouched. `refine` is intentionally omitted (not
    // `rerunRequested`): that flag fires on EVERY phase2_5 re-entry reason
    // (routing regen, per-axis-expansion resume, operator-overrides regen,
    // etc.), not specifically "new sibling evidence was requested" — the only
    // signal this integration treats as an explicit evidence-refresh request
    // is `FQPO_FORCE_SIBLING_FETCH` (spec §8). The `--refine` CLI verb itself
    // is separate machinery (refine.mjs's own spine-resolution leg) that does
    // not call runPhase2_5 at all.
    spine = await resolveSiblingSpine({
      featureId, runDir, decision, capabilityMatrixPaths, capabilitySlug, spine, manifestState, env,
    })
  }

  // Item 3.5: stanzas arrive POST-`subtractUnconfirmedValues`, so a value the
  // article declares unconfirmed can neither drive per-axis expansion (inside
  // the finalizer) nor be credited as consumed.
  const article = await readCapabilityArticleOrFail({ capabilityMatrixPaths, decision, featureId })
  const stanzas = article.stanzas

  // Item 4.4: the merge -> sanitize -> expand -> provenance -> accounting ->
  // stamp -> validate sequence now lives in the ONE shared finalizer both this
  // leg and --refine call, so persisted bytes cannot drift between them
  // (revision 13). `freshAuthoring` maps onto the finalizer's `mode` for
  // STAMPING purposes (step 8) only: a true first-authoring dispatch/resume
  // always stamps v2 (RD-Q5/ADR 0020); a finalized re-entry regen (wasFinalized
  // && rerunRequested) must behave like a --refine re-resolution here — it may
  // re-derive source_accounting from current inputs, but must NEVER silently
  // upgrade a grandfathered pre-002 spine — so it passes mode:'refine' for
  // this call (there is no separate "prior" spine object to carry from in this
  // leg; `priorSpine` is the SAME loaded spine, which is exactly what makes
  // carryForwardOrchestratorOwnedFields's "already stamped?" check correct).
  // finalizeSpineContract never throws on a business-rule failure — the
  // throw-vs-degrade POLICY below is this caller's own, unchanged by the
  // extraction (fresh hard-fails; a finalized re-entry degrades v2-only
  // errors to a warning, per enforceSpineValidation).
  const freshAuthoring = !wasFinalized
  let capabilityArticleInputs = { slug: capabilitySlug, resolvedPath: null, expectedPath: null, gatedReason: null }
  let siblingManifestInputs = {}
  let taxonomyInputs = {}
  if (spine && typeof spine === 'object') {
    const { sourceInputs, taxonomyAxisValues } = await readSpineContractInputs({
      featureId, runDir, decision, parityMapEntry: mapEntry, capabilityMatrixPaths, stanzas, dimensions: spine.dimensions, env,
    })
    capabilityArticleInputs = sourceInputs.capability
    siblingManifestInputs = sourceInputs.sibling
    taxonomyInputs = { ...sourceInputs.taxonomy, axisValues: taxonomyAxisValues }
  }

  const result = finalizeSpineContract({
    candidateSpine: spine,
    priorSpine: spine,
    operatorOverrides: (spine && spine.operator_overrides) || { added: [], excluded: [] },
    // Item 5.5: pendingReview rides on decisionContext so finalizeSpineContract's
    // shared stampPendingReviewIfPresent step (also used by --refine) stamps or
    // clears the spine top-level capability_draft_pending_review marker the SAME
    // way for both legs — never a second, drifting copy of this logic.
    decisionContext: { ...decisionContext, pendingReview },
    capabilityArticle: { ...capabilityArticleInputs, stanzas },
    siblingManifest: siblingManifestInputs,
    taxonomy: taxonomyInputs,
    mode: freshAuthoring ? 'fresh' : 'refine',
  })

  for (const warning of result.diagnostics.warnings) console.warn(`[phase2.5] ${warning}`)
  // Gap 4: crediting is CONTEXTUAL — a dimension must cite the slug/stanza,
  // carry the stanza's (or a per-axis) id, and emit a value subset. Printed
  // unconditionally (mirrors the pre-extraction code), regardless of
  // freshAuthoring — only the HARD-FAIL below is fresh-only.
  for (const err of result.diagnostics.capabilityErrors) {
    console.warn(`[phase2.5] CAPABILITY_PROVENANCE_INVALID: dimension "${err.dimensionId}" cites ${err.token} but ${err.reason}`)
  }

  enforceSpineValidation(result.diagnostics, { degradeV2: wasFinalized && rerunRequested, spinePath, featureId })

  // ADR 0025 §3, "required means consumed": a `required` decision — parity port
  // OR enhancement — cannot finalize on `empty`/`unreachable`. This is the gate
  // Gap 4 defeated: bare id matching reported `used` for a dimension that never
  // consulted the article. A spoofed/invalid citation is likewise fatal on the
  // fresh path; refine keeps its prior spine instead (resolveRefineSpine).
  if (freshAuthoring && result.diagnostics.capabilityErrors.length > 0) {
    throw new Error(
      `PHASE_2_5_INVALID_SPINE: CAPABILITY_PROVENANCE_INVALID — ${result.diagnostics.capabilityErrors
        .map((e) => `dimension "${e.dimensionId}" cites ${e.token} but ${e.reason}`).join('; ')}\n` +
      `Expected at ${spinePath}; feature ${featureId}.\n` +
      spineReresolveNextAction(spinePath),
    )
  }
  // Task 6 (2026-07-17 capability-evidence-acquisition plan, decision (a)):
  // `requiredConsumption` joins the never-degraded hardErrors class — it now
  // blocks on EVERY leg (fresh authoring AND finalized re-entry), not just
  // fresh. It used to be gated `freshAuthoring &&` alongside capabilityErrors
  // above, which let a finalized re-entry (wasFinalized && rerunRequested)
  // silently finalize a `required` decision having consumed NOTHING — the
  // gate ADR 0025 §3 exists to close. capabilityErrors (a spoofed/invalid
  // citation, just above) stays fresh-only on purpose: refine/finalized
  // re-entry legitimately retain the prior spine there instead
  // (resolveRefineSpine) — that policy is unchanged.
  //
  // This is safe to make unconditional ONLY because a remedy is always
  // in-band and reachable (plan controller addendum §2's hard rule): re-declare
  // capability_applicability=not-applicable via FQPO_FEATURE_TYPE (or supply
  // the missing evidence). resolveDecisionContext reads the declaration
  // channel BEFORE any self-heal on every leg that reaches this function, so
  // the very next invocation with a corrected declaration clears the halt —
  // proven by runPhase2_5.test.mjs's "(b-remedy)" and "(b2-remedy)" cases.
  // That re-declaration is the ONLY remedy named, on every leg — see
  // REQUIRED_CONSUMPTION_NEXT_ACTION below for why --resume is inert here.
  // error.code = 6 is this gate's own exit code (0/1/2/3/4/5 are already spoken
  // for: runPhase.mjs's usage-error=1 and REMEDIATION_REQUIRED=2, runPhase0_5's
  // halt=3, this file's own routing halt=5, and refine.mjs's parse-halt=4 /
  // UX-gate halt=3 / decision halt=5 — verified by grepping every
  // process.exit(...) call across the skill before picking 6).
  if (result.diagnostics.requiredConsumption) {
    const error = new Error(
      `PHASE_2_5_INVALID_SPINE: ${result.diagnostics.requiredConsumption.code} — ${result.diagnostics.requiredConsumption.message}\n` +
      `Expected at ${spinePath}; feature ${featureId}.\n` +
      REQUIRED_CONSUMPTION_NEXT_ACTION,
    )
    error.code = 6
    throw error
  }

  await writeJsonAtomic(spinePath, result.spine)

  task.feature_type = decision.feature_type
  task.legacy_reference = decision.legacy_reference
  task.capability_applicability = decision.capability_applicability
  // ADR 0025: there is no low-confidence guess to flag anymore — a decision is
  // decided or the run halted. Clear any marker a pre-0025 run left behind.
  delete task.type_unconfirmed
  // Item 5.5: mirror the SAME pendingReview onto task.json that just rode
  // through finalizeSpineContract onto the spine (both stamped from the one
  // `pendingReview` value this run resolved) — a promoted article clears the
  // marker on the very next resolution rather than leaving it stale.
  if (pendingReview) {
    task.capability_draft_pending_review = pendingReview
  } else {
    delete task.capability_draft_pending_review
  }
  task.current_phase = GATE
  await saveState(state)
  console.log('PHASE_2_5_COMPLETE')
}

// Pure-ish: flatten a fully self-consistent decisionContext (from
// resolvedCapabilityMatrixState, or the pre-existing one when the lane is not
// required) into the {decision, mapEntry, capabilitySlug, capabilityMatrixPaths}
// shape the rest of this phase already destructures from decisionContext, plus
// the pendingReview this evidence resolution produced (Item 5.5) —
// `null` when the lane is not required or the resolved article is already
// reviewed; `{slug, path}` when it is an unreviewed draft (restored-local or
// freshly remote-built alike — ADR 0025 §5, no origin field).
function flattenEvidenceState(resolvedDecisionContext, pendingReview = null) {
  const { decision, mapEntry, capabilitySlug, capabilityMatrixPaths } = resolvedDecisionContext
  return { decision, mapEntry, capabilitySlug, capabilityMatrixPaths, pendingReview }
}

// Item 5.3/5.4: logs the SAME `CAPABILITY_DRAFT_PENDING_REVIEW: <slug>` line
// regardless of whether the draft is a restored historical local article or a
// freshly adopted remote one (delta 3 — one lifecycle, no origin
// distinction), and surfaces a validation degrade loudly without a second
// hard-fail — the EXISTING required-consumption gate (finalizeSpineContract /
// enforceSpineValidation below) already fails the run for lack of evidence
// when capabilityMatrixPaths stays empty.
function logCapabilityEvidenceStage(ensured) {
  if (ensured.pendingReview) console.log(`CAPABILITY_DRAFT_PENDING_REVIEW: ${ensured.pendingReview.slug}`)
  if (ensured.stage === 'unreachable') {
    for (const d of ensured.article.diagnostics) {
      console.warn(`[phase2.5] CAPABILITY_DRAFT_INVALID: ${d.code}${d.message ? `: ${d.message}` : ''}`)
    }
  }
}

// I/O edge (Item 5.3): bounded prompt + dispatch for the tool-less
// capability-draft resolver — SAME propagation pattern as the existing
// spine-resolver dispatch below (runSingleAgent throws OrchestratorSpawnSignal
// under SPAWN_BRIDGE=orchestrator; it is NOT caught here, so it propagates
// through this function, prepareCapabilityEvidence, and runPhase2_5 unchanged;
// control returns here only after --resume, once the draft exists).
async function dispatchCapabilityDraftResolver({ decisionContext, runDir, featureId, env, fetchManifestPath }) {
  const manifest = JSON.parse(await readFile(fetchManifestPath, 'utf8'))
  const fetchRoot = join(runDir, 'context', `capability_fetch_${featureId}`)
  const slug = deriveCapabilitySlug(decisionContext.decision.legacy_reference)
  const rendered = await renderCapabilityDraftPrompt({ manifest, fetchRoot, slug, decision: decisionContext.decision })
  if (!rendered.ok) {
    // #363: name the receipt diagnostics + a reachable action, not a hand-repair
    // of machine-owned artifacts.
    throw new Error(
      `PHASE_2_5_${rendered.code}: ${describeCapabilityFetchFailure(rendered, { featureId, fetchRoot, reentry: '--resume' })}`,
    )
  }
  const draftPath = join(runDir, 'context', `capability_matrix_draft_${featureId}.md`)
  await runSingleAgent(`capability-draft-${featureId}`, rendered.prompt, draftPath, { phaseId: 'phase2_5', agentName: 'qa-capability-draft-resolver' })
}

// I/O edge (Item 5.3/5.4): prepares (and, on first entry, dispatches) remote
// capability evidence BEFORE the spine resolver runs, so its prompt/citation
// contract sees the real (possibly freshly adopted) article instead of a
// stale empty capabilityMatrixPaths snapshot (revision 14). Only meaningful
// when the decided lane is `required` — `not-applicable` passes the
// pre-existing decisionContext fields through untouched. `ensureCapabilityEvidence`
// itself never dispatches; this function owns that decision and the resulting
// throw-propagation exactly like the existing spine-resolver call site.
async function prepareCapabilityEvidence({ decisionContext, runDir, featureId, env }) {
  if (decisionContext.decision.capability_applicability !== 'required') {
    return flattenEvidenceState(decisionContext)
  }
  // This is the entry-point edge, so the two live-fetch dependencies are
  // resolved HERE and passed down as data: the subprocess handle and the
  // Confluence credentials. Both are gated on the same default-on lane flag
  // (FQPO_ENABLE_CAPABILITY_FETCH: unset means the lane RUNS; only an explicit
  // off-token opts out), and neither is ever resolved inside the library code
  // below.
  const execFile = resolveCapabilityFetchExecFile(env)
  const confluenceConfig = resolveCapabilityFetchConfluenceConfig(env)
  // Step 3 live dispatch (ADR 0025 §4): a real qa-capability-summarizer, threaded
  // in as DATA exactly like execFile/confluenceConfig above. On a Confluence
  // multi-hit its select/summarize throw OrchestratorSpawnSignal (via the
  // runner's seam) so the orchestrator spawns the summarizer and re-enters via
  // --resume — the phase WAITS for the summary before it can advance. runDir is
  // the summarizer's write root; runSingleAgent is already this module's bridge.
  const summarize = makeConfluenceSummarizer({ runSingleAgent, runDir, featureId, phaseId: 'phase2_5' })
  let ensured = await ensureCapabilityEvidence({ decisionContext, runDir, featureId, env, mode: 'fresh', execFile, confluenceConfig, summarize })
  if (ensured.stage === 'fetch-prepared') {
    await dispatchCapabilityDraftResolver({ decisionContext, runDir, featureId, env, fetchManifestPath: ensured.fetchManifestPath })
    // Only reached under a non-throwing bridge — re-run to pick up the
    // just-written draft, mirroring the spine resolver's own
    // re-read-after-dispatch pattern (loadExistingSpineOrThrow below).
    ensured = await ensureCapabilityEvidence({ decisionContext, runDir, featureId, env, mode: 'fresh', execFile, confluenceConfig, summarize })
  }
  logCapabilityEvidenceStage(ensured)
  return flattenEvidenceState(resolvedCapabilityMatrixState(ensured).decisionContext, ensured.pendingReview)
}

// The required-consumption halt's NEXT_ACTION. It names exactly ONE remedy,
// because exactly one is reachable — and naming an inert one is precisely the
// wedge shape the note on enforceSpineValidation below records ("...so the
// thrown 're-run with --resume' remediation was unreachable").
//
// Round 2 made this a per-leg split that still offered `--resume` on fresh.
// Round 3 removed that: **`--resume` is inert on EVERY leg this halt can fire
// on**, so there is no leg to split. Why (traced, not assumed):
//
//   * This halt is thrown from finalizeSpineContract's result, which is only
//     reached once a spine EXISTS on disk. A true first fresh run (no spine)
//     takes the `if (!spine)` branch at :80-85, dispatches the resolver, and
//     throws OrchestratorSpawnSignal — it never reaches this code at all.
//   * So by the time this can throw, `loadExistingSpineOrThrow` at :79 returns
//     a spine and control takes the `else` branch -> resolveSiblingSpine ->
//     decideSiblingSpineGate (siblingSpineGate.mjs:74) ->
//     decideSpineSiblingRefresh (sibling/provenance.mjs:140-142), which returns
//     'grandfather' or 'reuse' — never a re-dispatch — unless force/refine is
//     explicitly set, which a requiredConsumption failure never sets.
//   * Therefore a `--resume` retry re-runs the identical path and re-throws the
//     identical halt, forever.
//
// The re-declare clause is the one remedy PROVEN by test to clear this halt on
// every leg (runPhase2_5.test.mjs's "(b-remedy)" and "(b2-remedy)"). This
// mirrors refine.mjs's halt, which refuses to name --resume for the same
// reason.
const REQUIRED_CONSUMPTION_NEXT_ACTION =
  'NEXT_ACTION: clear the halt by re-declaring capability_applicability=not-applicable via ' +
  'FQPO_FEATURE_TYPE (run.sh ... --feature-type "...capability_applicability=not-applicable") if the ' +
  'capability lane genuinely does not apply, or supply the missing capability evidence.'

// #362 (plan 2026-07-18, Step 7): the followable remedy for the two
// spine-INVALID halts below — capabilityErrors on fresh authoring (:170) and
// enforceSpineValidation. Both fire ONLY once a spine EXISTS on disk, and
// --resume routes an existing spine to grandfather/reuse — never a
// re-dispatch (traced in the REQUIRED_CONSUMPTION note above) — so the old
// "re-run with --resume after the resolver produces a corrected file" was
// inert: it re-read the same invalid spine and re-threw forever (the exact
// unreachable-NEXT_ACTION wedge shape). Deleting the spine forces the
// `if (!spine)` branch (:80) to re-dispatch the resolver fresh — the one lever
// that actually produces a corrected spine — mirroring MALFORMED_SPINE's
// "delete or repair the file" remedy, which IS followable.
const spineReresolveNextAction = (spinePath) =>
  `NEXT_ACTION: delete ${spinePath} so the qa-spine-resolver re-dispatches and produces a corrected spine on the ` +
  'next run. Re-running with --resume alone re-reads the same invalid spine (an existing spine is not re-resolved) ' +
  'and re-throws this halt.'

// Fix round 2, Finding 1 (evidence-drift wedge): a finalized v2 parity-port
// plan whose capability evidence no longer resolves at re-entry (real
// precedent: 8 XF article remaps in v0.15.32.2) with no unconfirmed[]
// admission used to hard-throw PHASE_2_5_INVALID_SPINE on EVERY refine retry —
// loadExistingSpineOrThrow never re-dispatches, so the thrown "re-run with
// --resume" remediation was unreachable (permanent wedge). On the
// wasFinalized && rerunRequested path (degradeV2), v2 validation ERRORS
// degrade to loud V2_ERRORS_DEGRADED warnings, mirroring item 001's G4
// refine-degrade design; v1 (pre-002) errors still hard-fail everywhere, and
// the fresh-authoring path keeps the full hard-fail.
//
// I3 (adversarial review): sibling-provenance errors (`diagnostics.hardErrors`)
// are NEVER degraded, even when degradeV2 is true and there are zero v1
// errors — spec §8 states "Unknown, rejected, failed, or stale-generation
// references fail Phase 2.5 validation" unconditionally, with no refine-
// re-entry carve-out. Only the softer taxonomy/source_accounting/parity-
// staleness bucket (v2Errors minus hardErrors) may still degrade to a
// warning on a finalized re-entry. Consumes the diagnostics object
// finalizeSpineContract.mjs returns (Item 4.4) — same shape validateSpineShape
// used to return directly, so the degrade policy itself is unchanged.
function enforceSpineValidation(diagnostics, { degradeV2, spinePath, featureId }) {
  const { errors, v2Errors = [], hardErrors = [] } = diagnostics
  if (errors.length === 0) return
  const v1Errors = errors.filter((e) => !v2Errors.includes(e))
  const canDegrade = degradeV2 && v1Errors.length === 0 && hardErrors.length === 0
  if (canDegrade) {
    for (const err of v2Errors) console.warn(`[phase2.5] V2_ERRORS_DEGRADED (finalized re-entry): ${err}`)
    return
  }
  throw new Error(
    `PHASE_2_5_INVALID_SPINE: ${errors.join('; ')}\n` +
    `Expected at ${spinePath}; feature ${featureId}.\n` +
    spineReresolveNextAction(spinePath),
  )
}

// I/O edge (Item 3.5): read the resolved capability article with a TYPED
// diagnosis. For a REQUIRED mapped article, malformed/unreadable bytes are a
// hard failure — the old reader degraded every fault to `[]`, which made "the
// article is broken" indistinguishable from "the article has no stanzas" and let
// a required run finalize with no evidence. An ABSENT article is not fatal here:
// it is the remote-research trigger, and the required-consumption gate below
// still refuses to finalize without consumed pairs.
async function readCapabilityArticleOrFail({ capabilityMatrixPaths, decision, featureId }) {
  const path = capabilityMatrixPaths[0]
  if (!path) return { readStatus: 'absent', stanzas: [], reviewStatus: null, diagnostics: [] }
  const article = await readCapabilityMatrixArticle(path)
  for (const d of article.diagnostics) console.warn(`[phase2.5] ${d.code}${d.dimensionId ? ` (${d.dimensionId}${d.value ? `:${d.value}` : ''})` : ''}${d.message ? `: ${d.message}` : ''}`)
  if (article.readStatus === 'ok') return article
  if (decision.capability_applicability === 'required') {
    throw new Error(
      `PHASE_2_5_CAPABILITY_ARTICLE_${article.readStatus.toUpperCase()}: ${path} (feature ${featureId}) could not be used ` +
      `(${article.diagnostics.map((d) => d.code).join(', ')}). capability_applicability=required, so this is not degradable — ` +
      'repair the article or correct the decision, then re-run with --resume.',
    )
  }
  return article
}

// Loads coverage_spine.json. ENOENT -> null (fresh dispatch needed). Malformed
// JSON -> throws a clear, path-named error rather than silently re-dispatching
// over operator-visible state (mirrors runPhase4_5.mjs's loadExistingAuditOrThrow).
async function loadExistingSpineOrThrow(spinePath, featureId) {
  let raw
  try {
    raw = await readFile(spinePath, 'utf8')
  } catch (err) {
    if (err && err.code === 'ENOENT') return null
    throw err
  }
  try {
    return JSON.parse(raw)
  } catch (err) {
    throw new Error(`PHASE_2_5_MALFORMED_SPINE: ${spinePath} (feature ${featureId}) is not valid JSON: ${err.message}. Delete or repair the file, then re-run with --resume.`)
  }
}
