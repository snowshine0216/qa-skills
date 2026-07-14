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
import { SPINE_CONTRACT_VERSION, validateSpineV2, deriveSourceAccounting } from './spineCompletenessContract.mjs'
import {
  buildSpineResolverPrompt,
  readRoutingEvidence,
  resolveCapabilityMatrixPaths,
  applySpineValueSanitizer,
  sanitizePlatformMatrixTokens,
  readParityEvidenceText,
  readCapabilityMatrixStanzas,
  expandPerAxisDimensions,
  readSpineContractInputs,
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

  // Item 002 (ADR 0020, RD-Q5): on the FRESH-authoring path (!wasFinalized — a
  // first run OR a --resume of the resolver's just-written spine), stamp the v2
  // contract version and inject the mechanically-derived source_accounting so no
  // contract source can be silently skipped; validateSpineShape then enforces the
  // completeness/parity contract. A wasFinalized re-entry into an already-finalized
  // plan loads a genuinely pre-002 spine and grandfathers it (no stamp, warning only).
  const freshAuthoring = !wasFinalized
  let finalizedSpine = expandedSpine
  let validationContext = {}
  // Fix round 1 (ship-blocked P0-A): the validation CONTEXT must be built on
  // EVERY path that reaches validateSpineShape, not only the freshAuthoring
  // one. validateSpineShape's v2 gate keys off the PERSISTED
  // spine.spine_contract_version — a stale re-entry (wasFinalized &&
  // rerunRequested) into an already-v2-stamped plan still hits the v2 checks,
  // and an empty {} context there both false-fails every mechanically-complete
  // taxonomy axis AND vacuously satisfies the parity gate
  // (context.featureType !== 'parity-port' is trivially true against {}),
  // silently no-oping the exact escalation item 002 exists to enforce.
  // STAMPING (spine_contract_version + source_accounting injection) stays
  // freshAuthoring-only (RD-Q5/ADR 0020) — only context-building is
  // unconditional. Guard the null-spine case (a stub bridge can return with
  // no file written) — leave it to validateSpineShape(null), which throws
  // PHASE_2_5_INVALID_SPINE.
  if (expandedSpine && typeof expandedSpine === 'object') {
    const { sourceInputs, taxonomyAxisValues, featureType } = await readSpineContractInputs({
      featureId,
      runDir,
      routing,
      parityMapEntry: evidence.parityMapEntry,
      capabilityMatrixPaths,
      stanzas,
      dimensions: expandedSpine.dimensions,
      env,
    })
    const sourceAccounting = deriveSourceAccounting(sourceInputs)
    const capabilityEntry = sourceAccounting.find((e) => e.source === 'capability_matrix')
    validationContext = { featureType, capabilityEvidenceConsumed: capabilityEntry?.outcome === 'used', taxonomyAxisValues }
    if (freshAuthoring) {
      finalizedSpine = { ...expandedSpine, spine_contract_version: SPINE_CONTRACT_VERSION, source_accounting: sourceAccounting }
    }
  }
  await writeJsonAtomic(spinePath, finalizedSpine)

  const validation = validateSpineShape(finalizedSpine, validationContext)
  for (const warning of validation.warnings || []) console.warn(`[phase2.5] ${warning}`)
  enforceSpineValidation(validation, { degradeV2: wasFinalized && rerunRequested, spinePath, featureId })

  const merged = mergeOperatorOverrides({ ...finalizedSpine, ...routing }, finalizedSpine.operator_overrides || { added: [], excluded: [] })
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
function enforceSpineValidation(validation, { degradeV2, spinePath, featureId }) {
  if (validation.ok) return
  const v2Errors = validation.v2Errors || []
  const v1Errors = validation.errors.filter((e) => !v2Errors.includes(e))
  if (degradeV2 && v1Errors.length === 0) {
    for (const err of v2Errors) console.warn(`[phase2.5] V2_ERRORS_DEGRADED (finalized re-entry): ${err}`)
    return
  }
  throw new Error(`PHASE_2_5_INVALID_SPINE: ${validation.errors.join('; ')}\nExpected at ${spinePath}; feature ${featureId}; re-run with --resume after the resolver produces a corrected file.`)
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

// Structural + v2 completeness validation of what the agent wrote. The v1 checks
// (dimensions/platform_matrix array shape, ";"-in-value lint, SPINE_DISPOSITION_KEYS
// reason enforcement) are byte-preserved and run for every spine. The v2 checks
// (taxonomy completeness, source_accounting, parity gate) run ONLY when
// spine_contract_version >= 2; an unstamped spine is grandfathered with a loud
// SPINE_CONTRACT_PRE_002 warning (ADR 0020). The return gains an additive
// `warnings[]` array; existing `.ok`/`.errors` consumers (runPhase2_5.mjs,
// refine.mjs:515) are unaffected. Exported for refine.mjs's re-resolution leg.
// The additive `v2Errors` field (fix round 2, Finding 1) lists the subset of
// `errors` contributed by the v2 checks, so callers with a degrade policy
// (finalized re-entry) can tell them apart from the always-hard v1 errors.
export function validateSpineShape(spine, context = {}) {
  if (!spine || typeof spine !== 'object') return { ok: false, errors: ['spine is not an object'], warnings: [], v2Errors: [] }
  const errors = [...validateSpineV1(spine)]
  const warnings = []
  const v2Errors = []
  if ((Number(spine.spine_contract_version) || 0) >= SPINE_CONTRACT_VERSION) {
    const v2 = validateSpineV2(spine, context)
    v2Errors.push(...v2.errors)
    errors.push(...v2.errors)
    warnings.push(...v2.warnings)
  } else {
    warnings.push('SPINE_CONTRACT_PRE_002: no spine_contract_version stamp; v2 completeness/source/parity checks skipped (grandfathered)')
  }
  return { ok: errors.length === 0, errors, warnings, v2Errors }
}

// The pre-002 (v1) structural checks — dispositions kebab-case per
// SPINE_DISPOSITION_KEYS with a non-empty `reason`, no ";" in a dimension value.
// Unchanged from item 001; extracted so validateSpineShape can compose it with
// the v2 checks additively.
function validateSpineV1(spine) {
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
  return errors
}
