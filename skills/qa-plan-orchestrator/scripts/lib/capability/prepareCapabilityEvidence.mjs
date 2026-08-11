// Capability-evidence preparation (batch-6). Extracted out of runPhase2_5.mjs:
// prepares (and, on first entry, dispatches) remote capability evidence
// BEFORE the spine resolver runs, so its prompt/citation contract sees the
// real (possibly freshly adopted) article instead of a stale empty
// capabilityMatrixPaths snapshot.
//
// SIGNAL PROTOCOL: dispatchCapabilityDraftResolver's runSingleAgent call has
// NO try/catch around it — OrchestratorSpawnSignal (thrown under
// orchestrator dispatch) must propagate through it, through
// prepareCapabilityEvidence, and through runPhase2_5 unchanged, exactly like
// the spine-resolver dispatch in resolveOrDispatchSpine.mjs.
// ensureCapabilityEvidence itself never dispatches; this function owns that
// decision and the resulting throw-propagation.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { runSingleAgent } from '../spawnAgents.mjs'
import { deriveCapabilitySlug } from './capabilityFetchRunner.mjs'
import { ensureCapabilityEvidence, resolvedCapabilityMatrixState } from './ensureCapabilityEvidence.mjs'
import { renderCapabilityDraftPrompt, describeCapabilityFetchFailure } from './capabilityDraftPromptRenderer.mjs'
import { resolveCapabilityFetchExecFile, resolveCapabilityFetchConfluenceConfig } from './capabilityFetchEnvPolicy.mjs'
import { makeConfluenceSummarizer } from './capabilityConfluenceSummarizer.mjs'
import { readFrozenRuntime } from '../frozenEvidence/runtime.mjs'
import { requireFrozenFamily } from '../frozenEvidence/phaseAdapters.mjs'

// Pure-ish: flatten a fully self-consistent decisionContext (from
// resolvedCapabilityMatrixState, or the pre-existing one when the lane is not
// required) into the {decision, mapEntry, capabilitySlug, capabilityMatrixPaths}
// shape runPhase2_5.mjs destructures, plus the pendingReview this evidence
// resolution produced — `null` when the lane is not required or the resolved
// article is already reviewed; `{slug, path}` when it is an unreviewed draft
// (restored-local or freshly remote-built alike — ADR 0025 §5, no origin field).
function flattenEvidenceState(resolvedDecisionContext, pendingReview = null) {
  const { decision, mapEntry, capabilitySlug, capabilityMatrixPaths } = resolvedDecisionContext
  return { decision, mapEntry, capabilitySlug, capabilityMatrixPaths, pendingReview }
}

// Logs the SAME `CAPABILITY_DRAFT_PENDING_REVIEW: <slug>` line regardless of
// whether the draft is a restored historical local article or a freshly
// adopted remote one (delta 3 — one lifecycle, no origin distinction), and
// surfaces a validation degrade loudly without a second hard-fail — the
// EXISTING required-consumption gate (finalizeSpineContract / phase2.5's
// enforceSpineValidation) already fails the run for lack of evidence when
// capabilityMatrixPaths stays empty.
function logCapabilityEvidenceStage(ensured) {
  if (ensured.pendingReview) console.log(`CAPABILITY_DRAFT_PENDING_REVIEW: ${ensured.pendingReview.slug}`)
  if (ensured.stage === 'unreachable') {
    for (const d of ensured.article.diagnostics) {
      console.warn(`[phase2.5] CAPABILITY_DRAFT_INVALID: ${d.code}${d.message ? `: ${d.message}` : ''}`)
    }
  }
}

// I/O edge: bounded prompt + dispatch for the tool-less capability-draft
// resolver — SAME propagation pattern as the spine-resolver dispatch
// (resolveOrDispatchSpine.mjs).
export async function dispatchCapabilityDraftResolver({ decisionContext, runDir, featureId, env, fetchManifestPath }) {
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
  await runSingleAgent(`capability-draft-${featureId}`, rendered.prompt, draftPath, { phaseId: 'phase2_5', runDir, agentName: 'qa-capability-draft-resolver' })
}

// I/O edge: prepares (and, on first entry, dispatches) remote capability
// evidence BEFORE the spine resolver runs. Only meaningful when the decided
// lane is `required` — `not-applicable` passes the pre-existing
// decisionContext fields through untouched.
export async function prepareCapabilityEvidence({ decisionContext, runDir, featureId, env, frozenProvider = null, readRuntime = readFrozenRuntime }) {
  if (decisionContext.decision.capability_applicability !== 'required') {
    return flattenEvidenceState(decisionContext)
  }
  const runtime = await readRuntime({ runDir })
  if (runtime) {
    const frozen = frozenProvider
      ? await frozenProvider({ decisionContext, runDir, featureId, runtime })
      : frozenCapabilitySelection({ decisionContext, runDir, runtime })
    if (!isFrozenCapabilitySelection(frozen)) {
      throw new Error('FROZEN_EVIDENCE_GAP: capability has no valid frozen selection')
    }
    return flattenEvidenceState({
      ...decisionContext,
      capabilityMatrixPaths: [...(frozen.capabilityMatrixPaths || [])],
    }, frozen.pendingReview || null)
  }
  // This is the entry-point edge, so the two live-fetch dependencies are
  // resolved HERE and passed down as data: the subprocess handle and the
  // Confluence credentials. Both are gated on the same default-on lane flag
  // (FQPO_ENABLE_CAPABILITY_FETCH: unset means the lane RUNS; only an explicit
  // off-token opts out), and neither is ever resolved inside the library code
  // below.
  const execFile = resolveCapabilityFetchExecFile(env)
  const confluenceConfig = resolveCapabilityFetchConfluenceConfig(env)
  // A real qa-capability-summarizer, threaded in as DATA exactly like
  // execFile/confluenceConfig above. On a Confluence multi-hit its
  // select/summarize throw OrchestratorSpawnSignal (via the runner's seam) so
  // the orchestrator spawns the summarizer and re-enters via --resume — the
  // phase WAITS for the summary before it can advance.
  const summarize = makeConfluenceSummarizer({ runSingleAgent, runDir, featureId, phaseId: 'phase2_5' })
  let ensured = await ensureCapabilityEvidence({ decisionContext, runDir, featureId, env, mode: 'fresh', execFile, confluenceConfig, summarize })
  if (ensured.stage === 'fetch-prepared') {
    await dispatchCapabilityDraftResolver({ decisionContext, runDir, featureId, env, fetchManifestPath: ensured.fetchManifestPath })
    // Only reached under a non-throwing bridge — re-run to pick up the
    // just-written draft, mirroring the spine resolver's own
    // re-read-after-dispatch pattern.
    ensured = await ensureCapabilityEvidence({ decisionContext, runDir, featureId, env, mode: 'fresh', execFile, confluenceConfig, summarize })
  }
  logCapabilityEvidenceStage(ensured)
  return flattenEvidenceState(resolvedCapabilityMatrixState(ensured).decisionContext, ensured.pendingReview)
}

function isFrozenCapabilitySelection(selection) {
  return Boolean(selection)
    && Array.isArray(selection.capabilityMatrixPaths)
    && selection.capabilityMatrixPaths.length > 0
    && selection.capabilityMatrixPaths.every((path) => typeof path === 'string' && path.trim().length > 0)
}

function frozenCapabilitySelection({ runDir, runtime }) {
  const inventory = requireFrozenFamily({ runDir, runtime, family: 'capability' })
  return { capabilityMatrixPaths: inventory.targetPaths.filter(path => /\/capability_matrix_[^/]+\.md$/.test(path)), pendingReview: null }
}
