// Thin I/O orchestrator for QPO Phase 2.5 (coverage-spine resolver, ADR
// 0013/0014/0015). Assembles feature-type routing evidence -> classifyFeatureType
// (never auto-decides on weak evidence) -> dispatches qa-spine-resolver via the
// existing runSingleAgent + OrchestratorSpawnSignal protocol -> validates +
// merges operator_overrides forward on every regen (coverageSpine.mjs calling
// contract: the caller, here, must pass the FULLY-ACCUMULATED overrides).
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { writeJsonAtomic } from '../../../../lib/json-io.mjs'
import { loadState, saveState, isPhasePast } from './workflowState.mjs'
import { runSingleAgent } from './spawnAgents.mjs'
import { classifyFeatureType } from './featureTypeRouting.mjs'
import { mergeOperatorOverrides } from './coverageSpine.mjs'
import { SPINE_DISPOSITION_KEYS } from './spineCoverageValidator.mjs'
import {
  buildSpineResolverPrompt,
  readRoutingEvidence,
  resolveCapabilityMatrixPaths,
  applySpineValueSanitizer,
  sanitizePlatformMatrixTokens,
  readParityEvidenceText,
  readCapabilityMatrixStanzas,
  expandPerAxisDimensions,
} from './spineResolverInputs.mjs'
import { shouldHaltRouting, renderRoutingHalt, matchedParitySignals, preserveConfirmedRouting } from './routingHalt.mjs'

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

  const evidence = await readRoutingEvidence(featureId, runDir, task, env)
  const reResolvedRouting = classifyFeatureType(evidence)

  // G4 routing gate: an unconfirmed T3 guess on a parity-looking feature halts
  // (exit 5, manual-resume handshake) BEFORE the resolver dispatch — otherwise
  // the legacy capability matrix is never consulted (CONTEXT.md
  // "Routing-unconfirmed halt").
  //
  // Fix round 1, Finding 8: `rerunRequested` bypasses the completeness
  // short-circuit above so --refine can regen a PREVIOUSLY-FINALIZED plan's
  // spine — but a hard halt here would re-halt a plan that is already done
  // elsewhere in the pipeline (e.g. the parity-map was never populated for
  // it). Re-entering via refine on an already-finalized plan degrades to a
  // loud warning instead of exit(5).
  const paritySignalText = await readParityEvidenceText(featureId, runDir, evidence.keywordSignal)
  const g4WouldHalt = shouldHaltRouting(reResolvedRouting, paritySignalText)
  if (g4WouldHalt && !(wasFinalized && rerunRequested)) {
    console.log(renderRoutingHalt({ featureId, evidence: matchedParitySignals(paritySignalText).join(', ') }))
    process.exit(5)
  }
  if (g4WouldHalt) {
    console.warn(
      `[phase2.5] G4 routing-unconfirmed gate would halt, but this is a refine re-entry into an already-finalized plan ` +
      `(return_to_phase=phase2_5) — proceeding with a loud warning instead of HALT_ROUTING_UNCONFIRMED (exit 5). ` +
      `feature=${featureId} evidence=${matchedParitySignals(paritySignalText).join(', ')}`
    )
  }

  // Fix round 2, Finding 1 + round 3: a refine re-entry where
  // FQPO_FEATURE_TYPE is not re-supplied and the parity-map entry is absent
  // re-resolves T3/null and used to OVERWRITE the task's previously-confirmed
  // feature_type with null + type_unconfirmed:true (spreading into the spine
  // too). Round 2 guarded only the g4WouldHalt degrade path — but the
  // identical downgrade exists OUTSIDE the parity lane (a confirmed
  // enhancement/net-new plan re-enters with no parity signal, so no halt ever
  // intercepts it). Preservation therefore applies on EVERY rerunRequested
  // re-entry: never adopt a strictly-worse re-resolution over a confirmed
  // routing. First runs / non-refine regens are unchanged.
  const routing = rerunRequested ? preserveConfirmedRouting(task, reResolvedRouting) : reResolvedRouting
  if (routing !== reResolvedRouting) {
    console.warn(
      `[phase2.5] refine re-entry re-resolved a strictly-worse routing (feature_type ` +
      `"${reResolvedRouting.feature_type ?? 'null'}", unconfirmed) — re-resolution DISCARDED; preserving ` +
      `previously-confirmed feature_type "${task.feature_type}" / legacy_reference "${task.legacy_reference ?? 'null'}"`
    )
  }

  const spinePath = join(runDir, 'coverage_spine.json')
  const capabilityMatrixPaths = await resolveCapabilityMatrixPaths(evidence.parityMapEntry, env)

  let spine = await loadExistingSpineOrThrow(spinePath, featureId)
  if (!spine) {
    const prompt = buildSpineResolverPrompt({ featureId, runDir, routing, capabilityMatrixPaths })
    await runSingleAgent(`spine-${featureId}`, prompt, spinePath, { phaseId: 'phase2_5', agentName: 'qa-spine-resolver' })
    // Under SPAWN_BRIDGE=orchestrator this throws OrchestratorSpawnSignal (relayed
    // by runPhaseCli as SPAWN_MANIFEST); control returns here only after --resume.
    spine = await loadExistingSpineOrThrow(spinePath, featureId)
  }

  const sanitizedSpine = applySpineValueSanitizer(spine)

  // Fix round 4, Finding 1 (G3): per-axis dimension-id expansion is
  // MECHANICAL, not prompt-hoped — the live resolver run emitted a single
  // `metric-data-type` dimension with axes:null despite the article's
  // `axes: rows|columns` field and the agent-contract language. Deterministic
  // post-pass, idempotent, driven by the capability-matrix article's stanzas;
  // persisted back to coverage_spine.json BEFORE validation so the on-disk
  // spine is the expanded one even if validation then fails.
  const stanzas = await readCapabilityMatrixStanzas(capabilityMatrixPaths)
  const expandedSpine = expandPerAxisDimensions(sanitizedSpine, stanzas)
  await writeJsonAtomic(spinePath, expandedSpine)

  const validation = validateSpineShape(expandedSpine)
  if (!validation.ok) {
    throw new Error(`PHASE_2_5_INVALID_SPINE: ${validation.errors.join('; ')}\nExpected at ${spinePath}; feature ${featureId}; re-run with --resume after the resolver produces a corrected file.`)
  }

  const merged = mergeOperatorOverrides({ ...expandedSpine, ...routing }, expandedSpine.operator_overrides || { added: [], excluded: [] })
  // Fix round 1, Finding 4: sanitize platform_matrix[].token AFTER the merge —
  // operator-override-added tokens enter the spine here and bypass
  // applySpineValueSanitizer entirely (which only ever covered
  // dimensions[].values[]).
  const fullySanitized = sanitizePlatformMatrixTokens(merged)
  await writeJsonAtomic(spinePath, fullySanitized)

  task.feature_type = routing.feature_type
  task.legacy_reference = routing.legacy_reference
  task.type_unconfirmed = Boolean(routing.type_unconfirmed)
  task.current_phase = GATE
  await saveState(state)
  console.log('PHASE_2_5_COMPLETE')
  logTypeUnconfirmedNag(routing)
}

// Operator-visible signal for a T3-guessed (unconfirmed) feature_type — printed
// IN ADDITION TO PHASE_2_5_COMPLETE (never instead of it), mirroring
// runPhase0_5.mjs's PHASE_0_5_PROVISIONAL console-signal idiom. Without this, a
// fully-headless T3-only run stamps task.type_unconfirmed on disk but produces
// zero distinguishing stdout — the silent-misroute failure mode ADR 0014 exists
// to eliminate. Downstream Assumptions-surfacing of the flag is Task 4.6's scope.
function logTypeUnconfirmedNag(routing) {
  if (!routing.type_unconfirmed) return
  console.log(
    `PHASE_2_5_TYPE_UNCONFIRMED: feature_type "${routing.feature_type ?? 'null'}" is a T3 guess ` +
    `(tier ${routing.tier}, unconfirmed) — resolvable via --feature-type <type> or --refine`
  )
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

// Structural-only validation of what the agent wrote (semantic correctness —
// e.g. platform_matrix tokens being verbatim-from-registry — is the agent's
// job, per Task 4.4). Dispositions must be kebab-case per SPINE_DISPOSITION_KEYS
// with a non-empty `reason` (mirrors spineCoverageValidator.mjs's rule).
// Exported (Task 5.5b) so refine.mjs's spine-resolver re-resolution leg reuses the
// SAME schema-validation logic on resume rather than duplicating it.
export function validateSpineShape(spine) {
  if (!spine || typeof spine !== 'object') return { ok: false, errors: ['spine is not an object'] }
  const errors = []
  if (spine.dimensions !== undefined && !Array.isArray(spine.dimensions)) errors.push('dimensions must be an array')
  if (spine.platform_matrix !== undefined && !Array.isArray(spine.platform_matrix)) errors.push('platform_matrix must be an array')
  for (const dim of Array.isArray(spine.dimensions) ? spine.dimensions : []) {
    for (const value of Array.isArray(dim?.values) ? dim.values : []) {
      if (typeof value === 'string' && value.includes(';')) {
        errors.push(`dimension "${dim?.id ?? '(missing id)'}" value "${value}" contains ";" which is unrepresentable in the Iterates: grammar`)
      }
    }
  }
  for (const key of SPINE_DISPOSITION_KEYS) {
    const rows = spine[key]
    if (rows === undefined) continue
    if (!Array.isArray(rows)) { errors.push(`${key} must be an array`); continue }
    for (const row of rows) {
      if (!row || !row.reason) errors.push(`disposition "${key}" row ${row?.id ?? '(missing id)'} is missing a justification reason`)
    }
  }
  return { ok: errors.length === 0, errors }
}
