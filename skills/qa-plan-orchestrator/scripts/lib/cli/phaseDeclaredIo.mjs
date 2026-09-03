// PURE: what each dispatch branch declares it will read and write.
//
// Every path is taken from the resolver the pipeline ITSELF uses, never
// re-derived here. That is the whole discipline of this module: a guessed path
// is strictly worse than no declaration, because the S6 completeness gate turns
// "declared but absent" into a violation and a path nothing was ever going to
// write becomes a permanent false one. resolvePhaseSpawnOutputFiles documents
// the same trap for phase4c's zero-groups branch, where the generic fallback
// names a file NEITHER 4c path writes.
//
// INPUTS HAVE THREE SOURCES, and for a long time they had only one.
//
//   1. the state files EVERY phase reads through loadState
//   2. resolvePhasePrerequisiteFiles — the prerequisite GATE
//   3. DECLARED_INPUTS below — per-phase reads, each grounded in its read site
//   4. sharedArtifactInputs — the run-dir files MORE THAN ONE phase reads
//
// Source 2 alone was the bug. It answers "which files must exist before this
// phase may start", which is a different question from "which files does this
// phase read", and its table covers six phases. So BCIN-8194's instrumented
// pilot rendered SEVEN phases — phase0, phase0_5, phase1, phase2, phase2_5,
// phase4_5, phase7 — as "no declared inputs" on a run where every one of them
// had read files. The gate table is still the second source; it is no longer
// the only one.
//
// `declared: false` is the other half of staying honest. A required input and an
// optional read are different claims: phase0_5 stats the figma metadata and
// treats its absence AS the answer, so declaring it required would report the
// normal no-figma shape as a missing input. Only `declared: true` counts toward
// a phase's required-input tally.
//
// Which is also why phase1 gets no per-phase file rows: its real inputs are the
// manifest and the wiki reservoir, neither of which is a run-dir path knowable
// here. The `invocation` record carries what it was called with instead. A phase
// with no io row is not a violation; a phase with a WRONG io row is. (phase4_5
// was in that sentence too until source 4 gave it the prior xf_audit.json its
// dispatch decision really reads.)
import { join } from 'node:path'
import { resolveDraftMaterialOutputs, resolvePhaseSpawnOutputFiles, resolvePhasePrerequisiteFiles } from '../promptDrafting/phasePaths.mjs'
import { PHASE_TO_GATE } from '../workflowState/phasePipeline.mjs'
import { resolvePhase0MaterialOutputs } from '../phase0/phase0MaterialOutputs.mjs'
import { resolvePhase4cMaterialOutputs } from '../spawn/phase4cMaterialOutputs.mjs'
import { reviewRoundMaterialOutputs } from '../reviewLoop/reviewRoundPaths.mjs'
import { resolveXfMaterialOutputs } from '../xfAudit/xfMaterialOutputs.mjs'
import { phase1EvidenceOutputs } from './phase1EvidenceOutputs.mjs'
import { asDeclaredOutput, phase7DeclaredOutputs } from './phaseDeclaredIo.phase7.mjs'
import { sharedArtifactInputs } from './sharedArtifactInputs.mjs'

/** The branches whose outputs resolvePhaseSpawnOutputFiles already owns. */
export const SPAWN_OUTPUT_PHASES = Object.freeze([
  'phase1', 'phase3', 'phase4a', 'phase4c', 'phase4b', 'phase5a', 'phase5b', 'phase6',
])

const SPAWN_OUTPUT_PHASE_SET = new Set(SPAWN_OUTPUT_PHASES)
// Each entry is grounded in the branch's own write site:
//   phase0    loadState/saveState create both state files
//   phase2    runPhase2 logs this exact path as PHASE_2_COMPLETE
//   phase2_5  runPhase2_5 writeJsonAtomic(spinePath, ...)
const NON_SPAWN_OUTPUTS = {
  phase0: (featureId, runDir) => [join(runDir, 'task.json'), join(runDir, 'run.json')],
  phase2: (featureId, runDir) => [join(runDir, 'context', `artifact_lookup_${featureId}.md`)],
  phase2_5: (featureId, runDir) => [join(runDir, 'coverage_spine.json')],
  phase7: phase7DeclaredOutputs,
}

// workflowState/runStateIO.mjs loadState: `readJson(join(runDir, 'task.json'))`
// and the same for run.json, on every phase without exception. This is the one
// input every phase genuinely shares, and the reason no phase should ever again
// render with an empty input set.
const STATE_FILES = ['task.json', 'run.json']

// Scoped to the phases the pipeline actually dispatches. `loadState` is a claim
// about the pipeline branches in PHASE_TO_GATE; asserting it for an unrecognised
// phase id would declare a read on behalf of code that does not exist, which is
// the guessed path this module refuses to produce. Derived from the pipeline
// table rather than listed again here, so a phase added there cannot be
// silently missed by this one.
const PIPELINE_PHASES = new Set(Object.keys(PHASE_TO_GATE))

// phase0 CREATES the state files. On a fresh run they are absent when it opens,
// which is the normal shape rather than a missing input.
const OPTIONAL_STATE_PHASES = new Set(['phase0'])
const normalizeDraftPath = (runDir, draftPath) => {
  const text = String(draftPath || '').trim()
  return !text ? null : (text.startsWith(runDir) ? text : join(runDir, text))
}

// Per-phase reads that neither the state files nor the prerequisite gate cover.
const DECLARED_INPUTS = {
  phase1: (_featureId, runDir, task) => {
    const manifest = normalizeDraftPath(runDir, task?.provided_figma_frames_manifest)
    return manifest ? [{ path: manifest, declared: true }] : []
  },
  // runPhase0_5.mjs readCarriedForwardUxEvidence: `stat(metadataPath)` with a
  // `() => 0` fallback — the absence is the answer, hence optional.
  phase0_5: (featureId, runDir) => [
    { path: join(runDir, 'context', `figma_metadata_${featureId}.md`), declared: false },
  ],
  // runPhase2_5 resolveOrDispatchSpine is load-or-dispatch: on a resume it
  // reads the spine it wrote on the first pass, on a first pass there is none.
  phase2_5: (featureId, runDir) => [
    { path: join(runDir, 'coverage_spine.json'), declared: false },
  ],
  // phase7PlanPromotion.mjs:23 normalizes task.latest_draft_path and :66 reads
  // it — the draft it promotes. :55 reads the jira artifact only `if` present.
  phase7: (featureId, runDir, task) => {
    const draft = normalizeDraftPath(runDir, task?.latest_draft_path)
    return [
      ...(draft ? [{ path: draft, declared: true }] : []),
      { path: join(runDir, 'context', `jira_issue_${featureId}.md`), declared: false },
      { path: join(runDir, 'context', `execution_gate_assignments_${featureId}.json`), declared: false },
      { path: join(runDir, 'context', `execution_gate_assignments_${featureId}.provenance.json`), declared: false },
    ]
  },
}

export function resolveMaterialPhaseOutputs(phaseId, featureId, runDir, task = {}, options = {}) {
  if (phaseId === 'phase0') return resolvePhase0MaterialOutputs(featureId, runDir, task)
  if (phaseId === 'phase3') {
    return [
      join(runDir, 'context', `coverage_ledger_${featureId}.md`),
      join(runDir, 'context', `coverage_ledger_${featureId}.json`),
    ]
  }
  if (phaseId === 'phase4c') return resolvePhase4cMaterialOutputs(featureId, runDir, task, options)
  if (phaseId === 'phase4_5') return resolveXfMaterialOutputs(runDir, task, options)
  if (phaseId === 'phase4b' || phaseId === 'phase6') {
    return resolveDraftMaterialOutputs(phaseId, featureId, runDir, task, options)
  }
  if (phaseId === 'phase5a' || phaseId === 'phase5b') {
    const round = options.round ?? 1
    return reviewRoundMaterialOutputs({
      phaseId, featureId, runDir, round,
      preservationAuditWritten: task[`${phaseId}_preservation_audit_written`] === true,
    })
  }
  return []
}

function declaredOutputs(phaseId, featureId, runDir, task, options) {
  const material = resolveMaterialPhaseOutputs(phaseId, featureId, runDir, task, options)
  if (phaseId === 'phase1') {
    return [
      ...resolvePhaseSpawnOutputFiles(phaseId, featureId, runDir, task),
      ...phase1EvidenceOutputs(featureId, runDir, task),
      ...material,
    ]
  }
  if (SPAWN_OUTPUT_PHASE_SET.has(phaseId)) {
    const spawned = resolvePhaseSpawnOutputFiles(phaseId, featureId, runDir, task, options)
    const usage = phaseId === 'phase4a' ? spawned.map((path) => `${path}.usage.json`) : []
    return [...spawned, ...usage, ...material]
  }
  const resolve = NON_SPAWN_OUTPUTS[phaseId]
  return [...(resolve ? resolve(featureId, runDir) : []), ...material]
}

function declaredInputs(phaseId, featureId, runDir, task, options) {
  if (!PIPELINE_PHASES.has(phaseId)) return []
  const optionalState = OPTIONAL_STATE_PHASES.has(phaseId)
  const state = STATE_FILES.map((name) => ({ path: join(runDir, name), declared: !optionalState }))
  const prerequisites = (options.resolvedPrerequisites
    ?? resolvePhasePrerequisiteFiles(phaseId, featureId, runDir, task))
    .map((path) => ({ path, declared: true }))
  const perPhase = DECLARED_INPUTS[phaseId]?.(featureId, runDir, task) ?? []
  return [...state, ...prerequisites, ...perPhase, ...sharedArtifactInputs(phaseId, runDir)]
}

// The artifact ledger keys on path, so declaring one file twice inflates
// `declared_in` and makes the count disagree with the list the dashboard
// renders next to it. First declaration wins, and a later OPTIONAL row never
// downgrades an earlier required one.
function dedupeByPath(entries) {
  const byPath = new Map()
  for (const entry of entries) {
    const seen = byPath.get(entry.path)
    if (!seen) byPath.set(entry.path, entry)
    else if (entry.declared && !seen.declared) byPath.set(entry.path, entry)
  }
  return [...byPath.values()]
}

/**
 * Pure: `[{ direction, path, declared }]` for one phase — inputs first, in the
 * order the prerequisite check enforces them, then outputs.
 *
 * `declared` distinguishes a REQUIRED input from an optional read. Only the
 * required ones count toward the phase's input tally; both are traced, because
 * "this phase looked and found nothing" is a fact worth having.
 */
export function declaredPhaseIo(phaseId, featureId, runDir, task = {}, options = {}) {
  const safeTask = task || {}
  const inputs = dedupeByPath(declaredInputs(phaseId, featureId, runDir, safeTask, options))
  const outputs = dedupeByPath(declaredOutputs(phaseId, featureId, runDir, safeTask, options).map(asDeclaredOutput))
  return [
    ...inputs.map((entry) => ({ direction: 'in', path: entry.path, declared: entry.declared })),
    ...outputs.map((entry) => ({ direction: 'out', path: entry.path, declared: entry.declared })),
  ]
}
