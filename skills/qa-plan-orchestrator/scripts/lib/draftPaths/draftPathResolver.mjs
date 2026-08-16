// Draft-path resolution (batch-6 seam 6.0). Extracted out of runPhase.mjs,
// which statelessly re-exports these names so every existing import —
// production, test, and the dynamic import('./runPhase.mjs') that
// xfAudit/featureKeywordBag.mjs used to perform — keeps working unchanged
// (see runPhase.mjs's own re-export comment for why).
//
// This was moved specifically because runPhase4_5.mjs (a phase driver
// runPhase.mjs itself dispatches to) statically imported
// resolvePreviousDraftPath FROM runPhase.mjs — a domain->entrypoint reverse
// dependency the qpo-ratchet forbids, and one of the edges that held the
// runPhase2_5/runPhase4_5/xfAudit 8-module import cycle closed. Phase
// drivers and xfAudit/featureKeywordBag.mjs now import this leaf directly
// (its physical home) instead of reaching back into the dispatcher.
//
// findLatestPhaseDraftPath and normalizeDraftPath moved WITH
// resolvePreviousDraftPath because they are the path-construction/round-
// parsing primitives it is built from — the same cohesive "resolve a draft
// path for a phase" responsibility, not a convenience bundle. runPhase.mjs's
// own resolveDraftPath/selectPromotionSource (which stay behind — they are
// not part of the runPhase4_5.mjs reverse-dependency this seam exists to
// fix) import both back from here rather than each keeping a private copy.

import { readdir, mkdir, copyFile, stat } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileExists } from '../../../../../lib/json-io.mjs'
import { getNextPhaseRound } from '../workflowState/phaseOrder.mjs'

// Resolves an operator-facing draftPath (possibly relative, possibly already
// absolute under runDir) to an absolute path, or '' when absent/blank.
export function normalizeDraftPath(runDir, draftPath) {
  const normalized = String(draftPath || '').trim()
  if (!normalized) return ''
  return normalized.startsWith(runDir) ? normalized : join(runDir, normalized)
}

// Scans runDir/drafts for qa_plan_<phaseId>_r<N>.md and returns the path with
// the highest N, or '' when none exist (including when drafts/ itself is
// absent — readdir's ENOENT is swallowed to an empty listing).
export async function findLatestPhaseDraftPath(runDir, phaseId, options = {}) {
  const draftsDir = join(runDir, 'drafts')
  const excluded = normalizeDraftPath(runDir, options.excludePath)
  const entries = await readdir(draftsDir).catch(() => [])
  const prefix = `qa_plan_${phaseId}_r`
  const rounds = entries
    .map((name) => {
      const match = name.match(new RegExp(`^${prefix}(\\d+)(?:_repair_a(\\d+))?\\.md$`))
      return match ? { round: Number(match[1]), repair: Number(match[2] || 0), path: join(draftsDir, name) } : null
    })
    .filter((entry) => entry && entry.path !== excluded)
    .sort((left, right) => right.round - left.round || right.repair - left.repair)
  return rounds[0]?.path || ''
}

async function resolveAcceptedReconciledDraftPath(task, runDir, phaseId) {
  if (task?.latest_draft_phase !== phaseId) return ''
  const path = normalizeDraftPath(runDir, task.latest_draft_path)
  return path.endsWith('_reconciled.md') && await fileExists(path) ? path : ''
}

async function resolveReturnDraftPath(task, runDir, phaseId, excluded) {
  if (String(task?.return_to_phase || '').trim().toLowerCase() !== phaseId) return ''
  const taskDraftPath = normalizeDraftPath(runDir, task.latest_draft_path)
  if (taskDraftPath && taskDraftPath !== excluded && await fileExists(taskDraftPath)) return taskDraftPath
  return findLatestPhaseDraftPath(runDir, phaseId, { excludePath: excluded })
}

// An optional phase (phase4c before phase4b, phase4_5 before phase5a) only
// supplies the baseline when its draft is REAL and CURRENT — present, non-empty,
// and at least as new as the draft of the phase it interposes on.
//
// Adversarial pre-landing review (A1/A2). Existence alone is not enough:
//   * phase4_5 is not in ROUND_TRACKED_PHASES and shortCircuitXfAudit guarantees
//     "no draft mutation" when the XF lane is off, so a run that did round 1 with
//     the audit ON and a later round with it OFF leaves a round-1 4.5 draft beside
//     a fresh phase4b round-2 draft — and the stale one would win on filename;
//   * a crashed 4.5 leaves a zero-byte draft that would beat a good phase4b draft
//     and halt phase 5a on an empty baseline.
// Returns '' to mean "fall back to the mapped previous phase".
async function resolveInterposedDraftPath(runDir, interposedPhase, mappedPhase) {
  const interposed = await findLatestPhaseDraftPath(runDir, interposedPhase)
  if (!interposed) return ''
  const interposedStat = await stat(interposed).catch(() => null)
  if (!interposedStat || interposedStat.size === 0) return ''

  const mapped = mappedPhase ? await findLatestPhaseDraftPath(runDir, mappedPhase) : ''
  if (!mapped) return interposed
  const mappedStat = await stat(mapped).catch(() => null)
  if (!mappedStat) return interposed
  return interposedStat.mtimeMs >= mappedStat.mtimeMs ? interposed : ''
}

export async function resolvePreviousDraftPath(task, runDir, phaseId, options = {}) {
  const excluded = normalizeDraftPath(runDir, options.excludePath)
  const returnDraft = await resolveReturnDraftPath(task, runDir, phaseId, excluded)
  if (returnDraft) return returnDraft

  const previousMap = {
    phase4c: 'phase4a',
    phase4b: 'phase4a',
    phase4_5: 'phase4b',
    phase5a: 'phase4b',
    phase5b: 'phase5a',
    phase6: 'phase5b',
  }
  // Item 003 fix round 1 (finding 1): when phase4c ran, phase4b's coverage-preservation
  // "before" is the COMPRESSED draft, not the pre-compress 4a candidate draft — resolved via
  // the ACTUAL artifact on disk (an empty-groups 4c still writes qa_plan_phase4c_r<round>.md),
  // never via task.compress_groups field presence. A sticky/stale field (e.g. left over from a
  // transient flag-ON round, or a corrupted resume) must never override reality.
  //
  // BCIN-8194 backtest fix 2: phase5a's baseline follows the SAME rule for the same
  // reason. Phase 4.5 (the XF audit) sits between phase4b and phase5a and INJECTS
  // scenarios, so a phase5a baseline of phase4b already differs before phase 5a has
  // done anything — postValidatePhase5a's "the draft must differ from its input"
  // no-diff gate then passes vacuously. In the backtest that let phase 5a close
  // PHASE_5A_COMPLETE on a byte-identical draft with a `return phase5a` disposition
  // standing, carrying five blocking findings (including a P0 value misbinding) into
  // phase 5b — which caught it only because ITS baseline (phase5a) was the identical
  // file. A disabled/skipped 4.5 writes no draft, so absence correctly means phase4b.
  const OPTIONAL_INTERPOSED_PHASE = { phase4b: 'phase4c', phase5a: 'phase4_5' }
  const interposedPhase = OPTIONAL_INTERPOSED_PHASE[phaseId]
  const interposedDraftOnDisk = interposedPhase
    ? await resolveInterposedDraftPath(runDir, interposedPhase, previousMap[phaseId])
    : ''
  const previousPhase = interposedDraftOnDisk ? interposedPhase : previousMap[phaseId]
  if (!previousPhase) throw new Error(`No previous draft mapping configured for ${phaseId}`)

  const acceptedDraftPath = await resolveAcceptedReconciledDraftPath(task, runDir, previousPhase)
  if (acceptedDraftPath) return acceptedDraftPath
  const latestPhaseDraft = await findLatestPhaseDraftPath(runDir, previousPhase)
  if (latestPhaseDraft) return latestPhaseDraft

  if (task?.latest_draft_phase === previousPhase) {
    const taskDraftPath = normalizeDraftPath(runDir, task.latest_draft_path)
    if (taskDraftPath && await fileExists(taskDraftPath)) return taskDraftPath
  }

  const round = Number(task?.[`${previousPhase}_round`] || 1)
  return join(runDir, 'drafts', `qa_plan_${previousPhase}_r${round}.md`)
}

// resolveDraftPath moved here from runPhase.mjs (batch-8, postValidate domain
// seam) — the "resolve THIS phase's own current draft path" counterpart to
// resolvePreviousDraftPath's "resolve the PRIOR phase's draft path" above;
// both are the same draft-path-resolution responsibility this module owns.
// Used by every postValidatePhaseN function (4a/4b/4c/5a/5b/6).
export async function resolveDraftPath(task, runDir, phaseId) {
  const latestPhaseDraft = await findLatestPhaseDraftPath(runDir, phaseId)
  if (latestPhaseDraft) return latestPhaseDraft

  const taskDraftPath = task?.latest_draft_phase === phaseId
    ? normalizeDraftPath(runDir, task.latest_draft_path)
    : ''
  if (taskDraftPath && await fileExists(taskDraftPath)) return taskDraftPath

  const round = getNextPhaseRound(task, phaseId) > 1 ? getNextPhaseRound(task, phaseId) - 1 : 1
  return join(runDir, 'drafts', `qa_plan_${phaseId}_r${round}.md`)
}

// seedOutputDraftCopy moved here from runPhase.mjs (batch-8, spawn/CLI domain
// seam) — its sole caller (runSpawnPhase's per-phase agent dispatch) copies
// the phase's input draft to its output-draft path before spawning, the same
// "prepare a draft path for this phase" responsibility this module owns. Was
// part of this module's public export surface — re-exported from
// runPhase.mjs (facade).
export async function seedOutputDraftCopy({ inputDraftPath, outputDraftPath }) {
  if (!inputDraftPath || !outputDraftPath) return
  if (await fileExists(outputDraftPath)) return
  if (!(await fileExists(inputDraftPath))) return
  await mkdir(dirname(outputDraftPath), { recursive: true })
  await copyFile(inputDraftPath, outputDraftPath)
}
