// Pure + edge: the --refine verb (spec §5 steps 0-6). Pure helpers (parse-lint,
// evidence-hash manifest, disposition apply) live above `runRefine`, the thin
// I/O edge fn that composes them: parse-lint gate -> evidence-hash no-op check
// -> dispatch/resume the qa-refine-diff agent -> apply under the §4 validators
// + duplicate gate -> archive + write + re-export xmind + rewrite the manifest.
// Hand-edits are NEVER reformatted — a broken indent halts (HALT_REFINE_PARSE).
import { readFile, writeFile, rename, copyFile } from 'node:fs/promises'
import { join } from 'node:path'
import { readJson, writeJson, fileExists } from '../../../../lib/json-io.mjs'
import { loadState, saveState } from './workflowState/runStateIO.mjs'
import { nowCompactTimestamp } from './workflowState/workflowStateDefaults.mjs'
import { runSingleAgent, OrchestratorSpawnSignal } from './spawnAgents.mjs'
import { validateDraftCoveragePreservation } from './coveragePreservation/coveragePreservationContract.mjs'
import { parseDraftScenarioEntries } from './promptDrafting/draftScenarioEntries.mjs'
import { validateJourneySynthesisTablePreservation } from './reviewContracts/journeySynthesisContract.mjs'
import { findDuplicateCandidates } from './scenarioOps/duplicateGate.mjs'
import { resolveDecisionContext, buildCapabilityLifecycleFingerprint, capabilityStaleNotices } from './featureRouting/decisionContext.mjs'
import { applyCapabilityPendingReviewNotice } from './capability/capabilityPendingReviewNotice.mjs'
import { runRefineUxGate } from './uxEvidence/refineUxGate.mjs'
import { shouldClearFigmaPending, hasFigmaPendingMarker } from './uxEvidence/captureArrivalRecognizer.mjs'
import { isMainModule } from '../../../../lib/isMainModule.mjs'
import { parseLintBaseline, formatHaltRefineParse } from './refine/parseLintBaseline.mjs'
import { isRefineNoop } from './refine/refineNoopGate.mjs'
import { prepareRefineCapabilityEvidence, withPendingReviewMirrored } from './refine/prepareRefineCapabilityEvidence.mjs'
import { resolveRefineSpine, SPINE_RESOLUTION_FILENAME } from './refine/resolveRefineSpine.mjs'
import { buildRefineSpineStaleMessage } from './refine/buildRefineSpineStaleMessage.mjs'
import {
  BULLET_RE,
  PRIORITY_TAG_RE,
  stripPriorityTag,
  isScenarioLine,
  matchingScenarioLines,
  scenarioBlockBounds,
  findScenarioBlock,
  removeScenarioBlock,
  computeBaseIndent,
} from './scenarioOps/scenarioBlockEngine.mjs'

// Pure: drops `task.provisional` markers whose `kind` is in `kinds` (e.g. `figma-pending`
// cleared once late Figma evidence has arrived — uxPreflight.stampProvisional owns the
// marker shape `{ kind, created_at }`, this module only clears it).
export function clearMatchingProvisional(task, kinds) {
  const drop = new Set(kinds || [])
  const kept = (Array.isArray(task.provisional) ? task.provisional : []).filter((m) => !drop.has(m.kind))
  return { ...task, provisional: kept }
}

// Pure: apply refine dispositions to the baseline markdown. merge-into/supersede
// record a coverage-preservation audit entry (disposition names normalized to the
// §4 sidecar vocabulary) so the §4 validators + duplicate gate run on the result.
const DISP_TO_AUDIT = { 'merge-into': 'merged-into', supersede: 'superseded-by' }
const KNOWN_DISPOSITIONS = new Set(['add', 'merge-into', 'supersede', 'no-change'])

// Pure: fatal guard (item 4) — a disposition value outside the known vocabulary would
// otherwise fall through every filter in editScenarioBlocks (never removed, never added,
// never audited) and silently disappear. Validate the whole batch before any row is
// processed so a bad value never produces a partially-applied plan.
function validateDispositions(rows) {
  for (const d of rows) {
    if (!KNOWN_DISPOSITIONS.has(d.disposition)) {
      throw new Error(`REFINE_APPLY_UNKNOWN_DISPOSITION: disposition "${d.disposition}" (scenario_title "${d.scenario_title}") is not one of add|merge-into|supersede|no-change`)
    }
  }
}

export function applyRefine({ baseline, dispositions }) {
  const rows = (dispositions && dispositions.dispositions) || []
  validateDispositions(rows)
  const removed = rows
    .filter((d) => d.disposition === 'merge-into' || d.disposition === 'supersede')
    .map((d) => ({ removed_title: d.scenario_title, disposition: DISP_TO_AUDIT[d.disposition], target_title: d.target_title, reason: d.reason }))
  // The concrete markdown edit (strip merged/superseded scenario blocks, append `add`
  // scenarios with their new_matrix Applies-to line) is applied by editScenarioBlocks
  // below. plan is the merged markdown.
  const plan = editScenarioBlocks(baseline, rows)
  return { plan, auditSidecar: { round: 'refine', removed } }
}

// Task 5.4b: real qa_plan_final.md drafts put the <P#> tag LEADING the scenario text
// (output/qa-plan-orchestrator/BCIN-8337/qa_plan_final.md: 76/76 leading, zero trailing);
// older fixtures put it trailing. Position-agnostic, both ends. Item 003 (criterion 7):
// BULLET_RE, PRIORITY_TAG_RE, stripPriorityTag, isScenarioLine, matchingScenarioLines,
// scenarioBlockBounds, findScenarioBlock, removeScenarioBlock, computeBaseIndent were
// MOVED (pure move, no behaviour change) to ./scenarioBlockEngine.mjs, shared with phase
// 4c's applyCompressGroups; imported above.

function indentStr(n) {
  return ' '.repeat(n)
}

// Pure: renders just the scenario-title + optional Applies-to lines (no category/
// subcategory headers), relative to `baseIndent` — shared by a brand-new block and by
// insertion into an existing matching section (item 5). Renders `d.scenario_title`
// verbatim, so it emits the LEADING <P#> convention native to production drafts (task
// 5.4b) whenever the caller (the qa-refine-diff agent) supplies a leading-tag title — this
// module never synthesizes or repositions the tag itself. isScenarioLine/stripPriorityTag
// being position-agnostic is what lets a later disposition find the block this renders.
function buildScenarioLines(d, baseIndent) {
  const scenIndent = indentStr(baseIndent + 8)
  const stepIndent = indentStr(baseIndent + 12)
  const matrixLine = Array.isArray(d.new_matrix) && d.new_matrix.length
    ? [`${stepIndent}- Applies to: ${d.new_matrix.join('; ')}`]
    : []
  return [`${scenIndent}- ${d.scenario_title}`, ...matrixLine]
}

// Pure: renders one `add` disposition as a brand-new category/subcategory/scenario/
// Applies-to block, relative to `baseIndent` (item 1). Falls back to a synthetic
// category when the disposition carries none — the qa-refine-diff schema mandates
// category/subcategory today (item 5), but this stays defensive for older callers.
function buildAddBlock(d, baseIndent) {
  const category = d.category || 'Refine Additions'
  const subcategory = d.subcategory || category
  return [`${indentStr(baseIndent)}- ${category}`, `${indentStr(baseIndent + 4)}- ${subcategory}`, ...buildScenarioLines(d, baseIndent)]
}

// Pure (item 5 / reviewer Minor 1): the insertion point (line index) just past the last
// line of an existing category+subcategory section, or null when no baseline section
// matches both names exactly. Reusing an existing section avoids appending a duplicate
// header every time an `add` targets a category/subcategory that already exists.
function findSectionInsertionPoint(lines, category, subcategory, baseIndent) {
  const catIndent = baseIndent
  const subIndent = baseIndent + 4
  let inCategory = false
  for (let i = 0; i < lines.length; i += 1) {
    const m = lines[i].match(BULLET_RE)
    if (!m) continue
    const indent = m[1].length
    const text = lines[i].slice(m[0].length).trim()
    if (indent === catIndent) {
      inCategory = text === category
      continue
    }
    if (indent === subIndent && inCategory && text === subcategory) {
      return scenarioBlockBounds(lines, i).end
    }
  }
  return null
}

// Pure: places one `add` disposition — under its existing category+subcategory section
// when the baseline already has a section with matching names (item 5), otherwise as a
// brand-new section appended at the document's actual category indent (item 1).
function insertAddBlock(lines, d, baseIndent) {
  const category = d.category || 'Refine Additions'
  const subcategory = d.subcategory || category
  const insertAt = findSectionInsertionPoint(lines, category, subcategory, baseIndent)
  if (insertAt === null) return [...lines, ...buildAddBlock(d, baseIndent)]
  return [...lines.slice(0, insertAt), ...buildScenarioLines(d, baseIndent), ...lines.slice(insertAt)]
}

// Pure: applies `rows` to the baseline markdown lines — removes merge-into/supersede
// blocks, then places add blocks (reusing an existing matching section or appending a
// new one, both relative to the baseline's own indent). no-change rows are inert.
function editScenarioBlocks(baseline, rows) {
  const baseLines = baseline.split('\n')
  const baseIndent = computeBaseIndent(baseLines)
  const toRemove = rows.filter((d) => d.disposition === 'merge-into' || d.disposition === 'supersede')
  const afterRemoval = toRemove.reduce((acc, d) => removeScenarioBlock(acc, d), baseLines)
  const toAdd = rows.filter((d) => d.disposition === 'add')
  const finalLines = toAdd.reduce((acc, d) => insertAddBlock(acc, d, baseIndent), afterRemoval)
  return finalLines.join('\n')
}

// ---------------------------------------------------------------------------
// Task 5.5: `run.sh --refine` verb — runRefine edge fn + its pure helpers.
// ---------------------------------------------------------------------------

// Pure (binding handoff item 1): JSON-schema validation for refine_dispositions.json
// — shape + vocabulary + category/subcategory presence on `add` rows. Runs BEFORE
// applyRefine ever sees the file, so a malformed diff-agent output fails loudly here
// (REFINE_DISPOSITIONS_INVALID) with the baseline untouched, rather than failing deep
// inside the apply loop. Deliberately stricter than applyRefine's own internal
// vocabulary-only guard (validateDispositions above), which stays permissive/
// fallback-friendly for its own already-tested direct callers.
export function validateRefineDispositionsShape(json) {
  if (!json || typeof json !== 'object' || !Array.isArray(json.dispositions)) {
    return { ok: false, errors: ['refine_dispositions.json must be an object with a "dispositions" array'] }
  }
  const errors = json.dispositions.flatMap((d, i) => validateDispositionRowShape(d, i))
  return { ok: errors.length === 0, errors }
}

function validateDispositionRowShape(d, i) {
  const where = `dispositions[${i}]`
  if (!d || typeof d !== 'object') return [`${where} must be an object`]
  const errors = []
  if (!String(d.scenario_title || '').trim()) errors.push(`${where}.scenario_title is required`)
  if (!KNOWN_DISPOSITIONS.has(d.disposition)) errors.push(`${where}.disposition "${d.disposition}" is not one of add|merge-into|supersede|no-change`)
  if (!String(d.reason || '').trim()) errors.push(`${where}.reason is required`)
  if ((d.disposition === 'merge-into' || d.disposition === 'supersede') && !String(d.target_title || '').trim()) {
    errors.push(`${where}.target_title is required for disposition "${d.disposition}"`)
  }
  if (d.disposition === 'add') {
    if (!String(d.category || '').trim()) errors.push(`${where}.category is required for disposition "add"`)
    if (!String(d.subcategory || '').trim()) errors.push(`${where}.subcategory is required for disposition "add"`)
  }
  return errors
}

// Pure: the spine-input annotation, keyed off the ACTUAL refresh outcome for this round
// (resolveRefineSpine's status — 'refreshed' | 'stale' | 'absent'). Mirrors the three cases
// the qa-refine-diff role doc (.claude/agents/qa-refine-diff.agent.md, 8cb01cb3) documents:
// re-resolved this round, kept as the existing (possibly stale) spine because the resolver
// output was missing/invalid, or never existed at all (nothing to point the agent at).
function spineAnnotation(spineStatus) {
  if (spineStatus === 'refreshed') return "re-resolved against this round's new evidence"
  return 'EXISTING spine — NOT re-resolved this round; may lag the new evidence'
}

// Pure: prompt for the qa-refine-diff agent (spec §5 step 3). Points the agent at the
// baseline and the current evidence locations; the disposition schema/rules live in
// the agent's own role definition (mirrors buildSpineResolverPrompt's minimalism).
// `spineStatus` ('refreshed' | 'stale' | 'absent', from resolveRefineSpine's outcome this
// round) drives the spine-input line's annotation — omitted entirely when 'absent' (no
// coverage_spine.json exists for this run, so there is nothing at spinePath to point at).
export function buildRefineDiffPrompt({ featureId, finalPath, contextDir, spinePath, dispositionsPath, spineStatus }) {
  const spineLine = spineStatus === 'absent' ? [] : [`  - ${spinePath} (${spineAnnotation(spineStatus)})`]
  return [
    `Diff the hand-edited baseline for ${featureId} against newly-arrived evidence and emit refine dispositions.`,
    '',
    'Baseline (respect hand-edits, never rebuild from drafts):',
    `  - ${finalPath}`,
    '',
    'New/changed evidence to compare against:',
    `  - ${contextDir} (operator supplements, late Figma captures)`,
    ...spineLine,
    '',
    `Write refine_dispositions.json (the schema is in your role definition) to: ${dispositionsPath}`,
  ].join('\n')
}

// I/O: loads refine_dispositions.json. ENOENT -> null (dispatch needed). Malformed
// JSON -> throws a clear, path-named error (the phase4.5 sign-off pattern —
// loadExistingAuditOrThrow) rather than silently re-dispatching over a corrupt,
// operator-visible file.
async function loadExistingDispositionsOrThrow(dispositionsPath) {
  let raw
  try {
    raw = await readFile(dispositionsPath, 'utf8')
  } catch (err) {
    if (err && err.code === 'ENOENT') return null
    throw err
  }
  try {
    return JSON.parse(raw)
  } catch (err) {
    throw new Error(`REFINE_DISPOSITIONS_MALFORMED: ${dispositionsPath} is not valid JSON: ${err.message}. Delete or repair the file, then re-run with --resume.`)
  }
}

// Edge (I/O, injectable): the commit-phase op sequence for the refined plan (P0-1
// adversarial-review fix). The PREVIOUS sequence was rename(finalPath -> archive) then
// writeFile(finalPath, plan) — a kill between those two steps left qa_plan_final.md
// ABSENT (renamed away, never rewritten), and the next invocation's readFile(finalPath)
// at the top of runRefine threw an uncaught ENOENT with no self-heal. This sequence
// instead makes finalPath NEVER absent at any prefix:
//   1. write the new plan to a temp file in the SAME directory (finalPath untouched)
//   2. COPY (never rename/delete) the current finalPath to the archive path — finalPath
//      is still untouched; a copy leaves the original bytes in place at finalPath
//   3. rename(tempPath -> finalPath) — the ONE step where finalPath's content actually
//      transitions old -> new, and POSIX rename(2) is atomic within one filesystem
//      (same durability argument as lib/json-io.mjs's writeFileAtomic)
// A kill after step 1 or step 2 leaves finalPath holding the OLD (still-valid) plan.
// A kill after step 3 leaves finalPath holding the NEW (still-valid) plan. There is no
// window where finalPath is missing. fsOps is injectable (defaults unused here — the
// caller always passes real fs/promises fns) purely so tests can record call order and
// simulate a kill after any step without needing to send a real SIGKILL mid-write.
export async function commitRefinedPlan({ finalPath, archivePath, tempPath, plan, fsOps }) {
  const { writeFile: writeFileOp, copyFile: copyFileOp, rename: renameOp } = fsOps
  await writeFileOp(tempPath, plan, 'utf8')
  await copyFileOp(finalPath, archivePath)
  await renameOp(tempPath, finalPath)
}

// Edge (I/O): the --refine verb, spec §5 steps 0-6. Thin composition over the pure
// helpers above; process.exit(4) on the parse-lint halt is literal per the task brief
// (this is the one intentional exit-in-the-middle — the halt is a terminal, unresumable-
// without-a-hand-edit state, not a thrown error the caller composes further).
export async function runRefine(featureId, runDir) {
  const finalPath = join(runDir, 'qa_plan_final.md')
  const baseline = await readFile(finalPath, 'utf8')

  const lint = parseLintBaseline(baseline)
  if (!lint.ok) {
    console.error(formatHaltRefineParse(lint.regions, finalPath))
    process.exit(4)
    return
  }

  // Dynamic import deliberately: this file is the other surviving member of the
  // two-module cycle {refine.mjs, runPhase.mjs} (batch 6 collapsed every other
  // member; see docs/2026-07-19-qa-plan-orchestrator-module-decomposition/). A
  // static top-level import of runPhase.mjs's buildRefineEvidenceManifest here
  // would recreate that cycle. Mirrors this codebase's own established idiom
  // for lazy cross-module reuse (runPhase.mjs itself dynamic-imports
  // finalPlanHeader.mjs/objectsManifestEmitter.mjs/etc.).
  const { buildRefineEvidenceManifest, writeXmindmarkCompanion } = await import('./runPhase.mjs')

  const manifestPath = join(runDir, 'refine_evidence_manifest.json')
  const prevManifest = (await readJson(manifestPath, null)) || { hashes: {} }
  const currManifest = await buildRefineEvidenceManifest(runDir)

  // Loaded once, reused by the UX-evidence gate below, the spine-resolve prompt, and the
  // provisional-marker clear in the commit phase (task.json does not change in between).
  // Moved ABOVE the no-op gate (ADR-0016 / AC-1): the step-0.5 UX gate needs task.provisional
  // + seed_figma_url and MUST run before the no-op gate so a marker+unreachable case halts
  // even on a no-op evidence set. loadState is a pure snapshot read (defaults a missing
  // run.json) — the move is side-effect-free.
  const state = await loadState(featureId, runDir)

  // Step 0.5 (ADR-0016): UX-evidence gate — strictly after parse-lint (exit 4), strictly
  // before the evidence-hash no-op gate. A pure capture-arrival recognizer satisfies the
  // gate when real Figma evidence has landed; otherwise it reuses the phase-0.5 practice
  // (probeUxAccess + decidePreflight + FQPO_ALLOW_PROVISIONAL_UX). 'halt' exits 3 with
  // nothing modified and the marker retained; 'proceed' carries captureArrived to the clear.
  // A pass-path re-dispatch throws OrchestratorSpawnSignal (relayed as SPAWN_MANIFEST).
  const gate = await runRefineUxGate({
    featureId, runDir, task: state.task, run: state.run, prevManifest, currManifest,
  })
  if (gate.action === 'halt') {
    console.log(gate.haltText)
    process.exit(3)
    return
  }
  const captureArrived = gate.captureArrived

  // Re-read the manifest from disk (review Finding 1 / AC-5): the gate's pass branch may
  // have performed a SYNCHRONOUS in-process capture (reachable under any non-orchestrator
  // SPAWN_BRIDGE — e.g. `claude`/`codex`/`stub` — where the recapture dispatch resolves
  // and writes a fresh, sentinel-free context/figma_metadata_<KEY>.md before returning,
  // rather than throwing OrchestratorSpawnSignal). The `currManifest` snapshot taken above
  // was built BEFORE the gate ran and cannot see that write. Reusing it here would make
  // the no-op check below see the OLD hash set, wrongly report REFINE_NOOP, and return
  // before the marker-clear code — leaving figma-pending in place on the exact round
  // Figma evidence arrived. Recomputing fresh means the write is always counted.
  // Revision 25 — the decision + capability lifecycle resolve BEFORE the no-op
  // return. Two failure shapes hid behind the old ordering: (1) an undecided
  // legacy plan could no-op forever without ever being asked, and (2) a draft
  // promotion/demotion or an article edit changes nothing in the context/ hash
  // set, so REFINE_NOOP would silently swallow a real trust-state change.
  // Direct refine accepts the same declaration channel as the phase pipeline
  // (--refine <KEY> --feature-type "…" / FQPO_FEATURE_TYPE), and may self-heal
  // from a complete task answer for plans finalized before phase 2.5 persisted.
  let decisionContext = await resolveDecisionContext({
    featureId, task: state.task, env: process.env, allowTaskSelfHeal: true,
  })
  if (!decisionContext.ok) {
    console.log(decisionContext.haltText)
    process.exit(5)
    return
  }
  for (const notice of capabilityStaleNotices({ featureId, decision: decisionContext.decision, mapEntry: decisionContext.mapEntry })) {
    console.warn(`[refine] ${notice}`)
  }
  // Item 5.3/5.4: prepare (and, on first entry, dispatch) remote capability
  // evidence BEFORE the lifecycle fingerprint is computed, so a fresh
  // draft-adoption/association is visible to the no-op compare exactly like a
  // promotion/demotion/article edit already is (revision 14/25 — never a
  // stale pre-fetch decisionContext feeding the rest of this round). The
  // capability-fetch lane itself is ON by default here too (same policy as
  // the fresh phase-2.5 leg) — see lib/refine/prepareRefineCapabilityEvidence.mjs,
  // the extraction's new physical home for the default-on lane-gate comment
  // (batch-7).
  // Item 5.5: `currentPendingReview` is this round's PRE-existing task.json
  // marker — the "stay stale" degrade path returns it unchanged rather than
  // fabricating or wrongly clearing it.
  decisionContext = await prepareRefineCapabilityEvidence({
    decisionContext, runDir, featureId, env: process.env,
    currentPendingReview: state.task.capability_draft_pending_review ?? null,
  })
  const pendingReview = decisionContext.pendingReview ?? null
  // The lifecycle fingerprint rides in the SAME hash set the no-op compares, so
  // a promotion/demotion/article edit is an evidence change like any other.
  const lifecycleHashes = { 'capability:lifecycle': await buildCapabilityLifecycleFingerprint({ decisionContext }) }
  const postGateManifest = await buildRefineEvidenceManifest(runDir, lifecycleHashes)

  if (isRefineNoop(prevManifest, postGateManifest)) {
    console.log(`REFINE_NOOP: evidence hash set unchanged since the last refine/finalization for ${featureId}; baseline untouched`)
    return
  }

  // Task 5.5b (spec §5 step 2): rerun the spine resolver on new evidence only, before
  // the diff-agent leg — resolveRefineSpine dispatches under runPhase2_5.mjs's own
  // machinery and, on success, overwrites coverage_spine.json in place so the
  // qa-refine-diff prompt below (spinePath) reads the refreshed content. A spine
  // failure (no prior spine to refresh, or a degraded/invalid resolver output on
  // resume) never blocks --refine — it only keeps this stale-spine warning visible.
  const spineResolution = await resolveRefineSpine(featureId, runDir, decisionContext)
  if (!spineResolution.refreshed) {
    console.log(buildRefineSpineStaleMessage(spineResolution.status, spineResolution.spineMalformed))
  }

  const dispositionsPath = join(runDir, 'refine_dispositions.json')
  let dispositions = await loadExistingDispositionsOrThrow(dispositionsPath)
  if (!dispositions) {
    const prompt = buildRefineDiffPrompt({
      featureId,
      finalPath,
      contextDir: join(runDir, 'context'),
      spinePath: join(runDir, 'coverage_spine.json'),
      dispositionsPath,
      spineStatus: spineResolution.status,
    })
    await runSingleAgent(`refine-${featureId}`, prompt, dispositionsPath, { phaseId: 'refine', agentName: 'qa-refine-diff' })
    // Under SPAWN_BRIDGE=orchestrator this throws OrchestratorSpawnSignal (caught by
    // the main guard below, relayed as SPAWN_MANIFEST); control returns here only
    // after --resume, once the agent has written dispositionsPath.
    dispositions = await loadExistingDispositionsOrThrow(dispositionsPath)
  }

  const shapeCheck = validateRefineDispositionsShape(dispositions)
  if (!shapeCheck.ok) {
    throw new Error(`REFINE_DISPOSITIONS_INVALID: ${shapeCheck.errors.join('; ')}\nExpected at ${dispositionsPath}; feature ${featureId}; re-run with --resume after the diff agent produces a corrected file.`)
  }

  // applyRefine throws REFINE_APPLY_{NO_MATCH,AMBIGUOUS_TITLE,UNKNOWN_DISPOSITION}
  // (binding handoff item 2) — propagates to the main guard below, visible + non-zero,
  // baseline untouched (nothing has been written to disk yet at this point).
  const { plan, auditSidecar } = applyRefine({ baseline, dispositions })

  const preservation = validateDraftCoveragePreservation(baseline, plan, { auditSidecar })
  if (!preservation.ok) {
    throw new Error(`REFINE_VALIDATION_FAILED: ${preservation.failures.join('; ')}\nBaseline left untouched at ${finalPath}.`)
  }
  // Spec §4 pairs validateDraftCoveragePreservation with validateJourneySynthesisTablePreservation
  // (both accept the auditSidecar since Task 3.2 — same pairing postValidatePhase5a/5b/6 run).
  // editScenarioBlocks never touches the "## Journey Synthesis Table" section text itself, so a
  // merge-into/supersede on a scenario a journey chain references verbatim would otherwise leave
  // a stale chain reference on disk with nothing to catch it.
  const journeyPreservation = validateJourneySynthesisTablePreservation(baseline, plan, { auditSidecar })
  if (!journeyPreservation.ok) {
    throw new Error(`REFINE_VALIDATION_FAILED: ${journeyPreservation.failures.join('; ')}\nBaseline left untouched at ${finalPath}.`)
  }
  // Duplicate gate (spec §5 step 4): hints only, per duplicateGate.mjs's own
  // documented contract (a mechanical pre-pass the qa-reviewer rubric resolves
  // elsewhere) — reported, never blocking, since --refine has no reviewer round.
  const dupCandidates = findDuplicateCandidates(parseDraftScenarioEntries(plan))
  if (dupCandidates.length > 0) {
    console.log(`REFINE_DUPLICATE_CANDIDATES: ${dupCandidates.map((p) => `"${p.a}" ~ "${p.b}" (${p.ratio.toFixed(2)})`).join('; ')} — hints only, review before the next refine`)
  }

  // Commit phase: from here on we write. `ts` is computed once at this I/O edge and
  // reused for every archive this round (plan, dispositions, xmindmark/xmind).
  const ts = nowCompactTimestamp()

  // Clear-on-arrival contract (ADR-0016 / G4): the figma-pending marker is cleared ONLY
  // when it is present AND capture arrival was observed by the step-0.5 gate (recognizer
  // or a successful pass-path re-dispatch). An operator supplement alone passes the no-op
  // gate while Figma is still unreachable, so an unconditional clear would drop the
  // PROVISIONAL banner with no evidence behind it. Every clear routes through
  // shouldClearFigmaPending, making G4 structural rather than a comment.
  const willClearFigmaPending = shouldClearFigmaPending({ markerPresent: hasFigmaPendingMarker(state.task), captureArrived })
  const taskWithMarker = state.task
  const taskAfterClear = willClearFigmaPending ? clearMatchingProvisional(state.task, ['figma-pending']) : state.task

  // Follow-up (project_oracle_recall_refine_gate_autodev §8): the PROVISIONAL banner and
  // the suppressed UX / Figma row are both pure functions of the figma-pending marker in
  // buildFinalPlanHeader (finalPlanHeader.mjs) — clearing the marker above without
  // re-rendering the already-committed header would leave qa_plan_final.md contradicting
  // the marker state (stale banner, missing row). Re-render BEFORE commitRefinedPlan
  // writes `plan` to disk, using the SAME jiraBaseUrl/jiraIssueArtifactBody inputs
  // runPhase7 used to build the original header, so the reconstructed old header matches
  // it as an exact prefix. reRenderClearedFigmaHeader no-ops (replaced:false) when it
  // doesn't match (e.g. an operator hand-edited the header) rather than corrupting it.
  // Dynamic import mirrors this module's established idiom for lazy cross-module reuse
  // (see the buildRefineEvidenceManifest import above).
  let plannedCommit = plan
  if (willClearFigmaPending) {
    const { reRenderClearedFigmaHeader } = await import('./final/finalPlanHeader.mjs')
    const jiraIssueArtifactPath = join(runDir, 'context', `jira_issue_${featureId}.md`)
    const jiraIssueArtifactBody = (await fileExists(jiraIssueArtifactPath))
      ? await readFile(jiraIssueArtifactPath, 'utf8')
      : ''
    const rerendered = reRenderClearedFigmaHeader({
      plan: plannedCommit,
      featureId,
      taskWithMarker,
      taskCleared: taskAfterClear,
      run: state.run,
      jiraBaseUrl: process.env.JIRA_BASE_URL,
      jiraIssueArtifactBody,
    })
    plannedCommit = rerendered.plan
  }

  // Item 5.5: re-derive the pending-review notice deterministically on the
  // commit-bound text — this is a persisted-plan write boundary like every
  // phase post-validator, so a hand-edit or the diff-agent's own output
  // dropping the row must never silently ship a plan missing it.
  plannedCommit = applyCapabilityPendingReviewNotice(plannedCommit, pendingReview, featureId)

  // P0-1: commitRefinedPlan (write-temp -> copy-archive -> atomic-rename) replaces the
  // old rename-then-writeFile sequence — finalPath is never absent at any prefix (see
  // the helper's doc comment above). dispositionsPath is archived AFTER the plan commit
  // (not before, as it was originally): archiving it first and then dying before the
  // plan write used to compound the ENOENT window with an already-consumed dispositions
  // file on retry; now a kill in that same gap just leaves dispositionsPath still present
  // for the next invocation to re-consume (loudly fails REFINE_APPLY_NO_MATCH against the
  // already-updated baseline rather than silently losing qa_plan_final.md).
  await commitRefinedPlan({
    finalPath,
    archivePath: join(runDir, `qa_plan_final_pre-refine_${ts}.md`),
    tempPath: join(runDir, `qa_plan_final_${ts}.tmp`),
    plan: plannedCommit,
    fsOps: { writeFile, copyFile, rename },
  })
  // Archive (never delete) the resolved dispositions alongside the pre-refine plan —
  // otherwise the NEXT refine's loadExistingDispositionsOrThrow would find this
  // already-applied file and skip dispatching on genuinely new evidence.
  await rename(dispositionsPath, join(runDir, `refine_dispositions_pre-refine_${ts}.json`))

  // Archive (never delete) a completed spine-resolution output too, for the same
  // reason as dispositions above — otherwise the NEXT round's resolveRefineSpine
  // would find it still present and skip re-dispatching against ITS new evidence.
  // Deferred to the commit phase (not resolveRefineSpine itself) so a downstream
  // failure earlier in this round (e.g. REFINE_DISPOSITIONS_INVALID) leaves it in
  // place for a retry to re-consume rather than re-dispatching the agent.
  const spineResolutionPath = join(runDir, SPINE_RESOLUTION_FILENAME)
  if (await fileExists(spineResolutionPath)) {
    await rename(spineResolutionPath, join(runDir, `refine_spine_resolution_pre-refine_${ts}.json`))
  }

  // Item 5.5: mirror the SAME pendingReview onto task.json that just rode
  // through resolveRefineSpine -> finalizeSpineContract onto the spine, and
  // into the committed plan text above — one value, three surfaces.
  state.task = withPendingReviewMirrored(taskAfterClear, pendingReview)
  await saveState(state)

  const xmindmarkPath = join(runDir, 'qa_plan_final.xmindmark')
  const finalizationRecordPath = join(runDir, 'context', `finalization_record_${featureId}.md`)
  await writeXmindmarkCompanion(xmindmarkPath, finalPath, finalizationRecordPath, ts, runDir)

  // Recomputed fresh (not the `currManifest` snapshot taken before the spine-resolve
  // leg above) — resolveRefineSpine may have overwritten coverage_spine.json in
  // place, and buildRefineEvidenceManifest hashes that file too. Persisting the
  // stale pre-resolve snapshot would record a hash mismatching what is actually on
  // disk, making the NEXT refine round see a false "new evidence" on the spine alone.
  // The lifecycle key is re-stamped here (same hash set as the no-op compare
  // above), so the NEXT refine can recognize an unchanged lifecycle instead of
  // treating the missing key as a change.
  await writeJson(manifestPath, await buildRefineEvidenceManifest(runDir, lifecycleHashes))

  console.log(`REFINE_APPLIED: ${featureId} — ${auditSidecar.removed.length} scenario(s) merged/superseded, qa_plan_final.md updated`)
}

if (isMainModule(import.meta.url)) {
  const [featureId, runDir] = process.argv.slice(2)
  runRefine(featureId, runDir).catch((error) => {
    if (error instanceof OrchestratorSpawnSignal) {
      process.stdout.write(`SPAWN_MANIFEST: ${error.manifestPath}\n`)
      process.exit(0)
      return
    }
    console.error(error.message)
    process.exit(Number.isFinite(error.code) ? error.code : 1)
  })
}
