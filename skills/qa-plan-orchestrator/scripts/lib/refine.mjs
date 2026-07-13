// Pure + edge: the --refine verb (spec §5 steps 0-6). Pure helpers (parse-lint,
// evidence-hash manifest, disposition apply) live above `runRefine`, the thin
// I/O edge fn that composes them: parse-lint gate -> evidence-hash no-op check
// -> dispatch/resume the qa-refine-diff agent -> apply under the §4 validators
// + duplicate gate -> archive + write + re-export xmind + rewrite the manifest.
// Hand-edits are NEVER reformatted — a broken indent halts (HALT_REFINE_PARSE).
import { createHash } from 'node:crypto'
import { readFile, writeFile, rename, copyFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readJson, writeJson, fileExists } from '../../../../lib/json-io.mjs'
import { loadState, saveState, nowCompactTimestamp, getSkillRoot } from './workflowState.mjs'
import { runSingleAgent, OrchestratorSpawnSignal } from './spawnAgents.mjs'
import { parseDraftScenarioEntries, validateDraftCoveragePreservation, validateJourneySynthesisTablePreservation } from './qaPlanValidators.mjs'
import { findDuplicateCandidates } from './duplicateGate.mjs'
import { mergeOperatorOverrides } from './coverageSpine.mjs'
import { validateSpineShape } from './runPhase2_5.mjs'
import { carryForwardOrchestratorOwnedFields, deriveSourceAccounting } from './spineCompletenessContract.mjs'
import {
  applySpineValueSanitizer,
  sanitizePlatformMatrixTokens,
  readParityMapEntry,
  resolveCapabilityMatrixPaths,
  readCapabilityMatrixStanzas,
  readSpineContractInputs,
} from './spineResolverInputs.mjs'
import { runRefineUxGate } from './refineUxGate.mjs'
import { shouldClearFigmaPending, hasFigmaPendingMarker } from './captureArrivalRecognizer.mjs'

const BULLET_RE = /^(\s*)[-*] /

// Strict-grammar lint gate for the refine baseline (spec §5 step 0): enforces
// the 4-space-multiple indent grammar required by the downstream qa-browser-test
// parser (parseQaPlan.mjs indentLevel() rounds spaces/4 — off-grid indents
// silently mis-level; ADR 0012). DELIBERATELY stricter than qaPlanValidators'
// permissive parseDraftScenarioEntries: content can be validator-parseable yet
// still corrupt downstream execution. Reports only; never reformats.
export function parseLintBaseline(markdown) {
  const lines = String(markdown || '').split('\n')
  const regions = []
  lines.forEach((line, idx) => {
    const m = line.match(BULLET_RE)
    if (!m) return
    if (m[1].length % 4 !== 0) {
      regions.push({ line: idx + 1, expectedIndent: 'a multiple of 4 spaces', got: `${m[1].length} spaces` })
    }
  })
  return { ok: regions.length === 0, regions }
}

// Pure: sha256 hex digest of one evidence file's content. Hashes RAW BYTES
// when given a Buffer/Uint8Array (figma capture outputs and other binary
// artifacts must never round-trip through a lossy utf8 string decode —
// Task 4.6's reviewer flagged exactly this gap in buildRefineEvidenceManifest,
// deferred to this task). A plain string (the common context/*.md case, and
// what the literal brief test passes) hashes exactly as before.
function hashEvidenceContent(content) {
  const data = Buffer.isBuffer(content) || content instanceof Uint8Array ? content : String(content)
  return createHash('sha256').update(data).digest('hex')
}

// Pure: builds the evidence-hash manifest (spec §5 step 6) from an ordered
// list of { path, content } pairs — content hashes of every context/ file,
// figma capture output, and spine input. No I/O here; the caller (phase 7 /
// --refine) is responsible for reading files and assembling the pairs.
export function buildEvidenceManifest(fileHashPairs) {
  const hashes = {}
  for (const { path, content } of fileHashPairs || []) {
    hashes[path] = hashEvidenceContent(content)
  }
  return { hashes }
}

// Pure: true when two evidence manifests have identical hash SETS — same
// paths, same hashes, in any order. Covers adds, edits, AND deletions
// uniformly: a path present in one manifest but absent from the other (add
// or delete) changes the key-set length/membership and fails the check just
// like a changed hash (edit) does. Hand-edits to qa_plan_final.md are NOT
// evidence — callers must never include the baseline in either manifest.
export function isRefineNoop(prevManifest, currManifest) {
  const a = (prevManifest && prevManifest.hashes) || {}
  const b = (currManifest && currManifest.hashes) || {}
  const ak = Object.keys(a).sort()
  const bk = Object.keys(b).sort()
  if (ak.length !== bk.length || ak.some((k, i) => k !== bk[i])) return false
  return ak.every((k) => a[k] === b[k])
}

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
// older fixtures put it trailing. Position-agnostic, both ends, mirroring
// qaPlanValidators.mjs's :484 trailing-only STRIP (also generalized to both ends —
// P1b pre-landing finding) — strip must stay ANCHORED, a mid-string "<P1>" inside prose
// is never a tag. isScenarioLine below reuses this same anchored regex as its detect
// (P1a pre-landing finding: qaPlanValidators.mjs's :514 detect style,
// `/<P\d+>/i.test(line)`, is unanchored and was the origin of the bug isScenarioLine
// used to inline here — a scenario line carries the tag at either END, never mid-prose).
// leading wins if both present; trailing tag left in title — pinned by test
const PRIORITY_TAG_RE = /^\s*<P\d+>\s*|\s*<P\d+>\s*$/i

// Pure: title comparison ignores the <P#> tag (leading or trailing) — parseQaPlan's
// extractPriority strips the same tag into a separate `priority` field, so "the title" a
// disposition must match is the tag-stripped one regardless of where scenario_title
// carries it verbatim.
function stripPriorityTag(text) {
  return String(text || '').replace(PRIORITY_TAG_RE, '').trim()
}

// Pure: true when a bullet line's text (marker already stripped) is a SCENARIO-level
// line, not a category/subcategory/step line (item 2). The plan grammar's only reliable
// marker for this is the <P#> priority tag — validateBudgetBand's countScenarioTags and
// parseQaPlan's own scenario-line assembly (level 2) both key off the same tag.
// Category/subcategory/step lines never carry it, so this is the narrowest reliable
// discriminator without hardcoding an absolute indent level (which would break across the
// module's two documented conventions — see item 1). ANCHORED at either end (mirrors
// PRIORITY_TAG_RE/stripPriorityTag above) — the tag can lead or trail the scenario text,
// but a step whose PROSE merely mentions a <P#>-shaped substring mid-sentence (e.g.
// "verify the <P2> flag renders") is never a scenario line; a bare unanchored
// /<P\d+>/i.test would wrongly match it (P1a pre-landing finding), corrupting
// scenarioBlockBounds' depth computation for merge-into/supersede.
function isScenarioLine(text) {
  return PRIORITY_TAG_RE.test(text)
}

// Pure: 0-based indices of every SCENARIO-level line (item 2) whose tag-stripped text
// equals the tag-stripped `title` (callers report 1-based line numbers from these).
function matchingScenarioLines(lines, title) {
  const target = stripPriorityTag(title)
  const matches = []
  for (let i = 0; i < lines.length; i += 1) {
    const m = lines[i].match(BULLET_RE)
    if (!m) continue
    const rest = lines[i].slice(m[0].length)
    if (!isScenarioLine(rest) || stripPriorityTag(rest) !== target) continue
    matches.push(i)
  }
  return matches
}

// Pure: the block spanned by the bullet at line index `i` — from that line through
// every following line indented deeper than it (relative-indent scan, correct
// regardless of the document's absolute category/subcategory/scenario indent depth;
// parseLintBaseline enforces the 4-space grammar upstream).
function scenarioBlockBounds(lines, i) {
  const indent = lines[i].match(BULLET_RE)[1].length
  let end = i + 1
  while (end < lines.length) {
    const mn = lines[end].match(BULLET_RE)
    if (mn && mn[1].length <= indent) break
    end += 1
  }
  return { start: i, end }
}

// Pure: locates a scenario's block by exact (tag-stripped) title match, restricted to
// scenario-LEVEL lines only (item 2). Throws REFINE_APPLY_AMBIGUOUS_TITLE (item 3) when
// the tag-stripped title matches more than one scenario line — two baseline titles that
// differ only by their <P#> tag must never resolve to a silent first-match-wins.
function findScenarioBlock(lines, title) {
  const matches = matchingScenarioLines(lines, title)
  if (matches.length > 1) {
    const lineNos = matches.map((i) => i + 1).join(', ')
    throw new Error(`REFINE_APPLY_AMBIGUOUS_TITLE: scenario_title "${title}" (stripped: "${stripPriorityTag(title)}") matched ${matches.length} baseline scenario lines at lines ${lineNos} — cannot disambiguate`)
  }
  if (matches.length === 0) return null
  return scenarioBlockBounds(lines, matches[0])
}

// Pure: removes one merge-into/supersede scenario's block. A scenario_title matching no
// baseline block is a fatal error, never a silent no-op — an unapplied removal would
// leave the audit sidecar and the plan text disagreeing about what was removed (the
// audit-vs-plan divergence risk called out against Task 5.3's diff-agent output).
function removeScenarioBlock(lines, d) {
  const block = findScenarioBlock(lines, d.scenario_title)
  if (!block) {
    throw new Error(`REFINE_APPLY_NO_MATCH: scenario_title "${d.scenario_title}" (${d.disposition}) matched no baseline scenario block`)
  }
  return [...lines.slice(0, block.start), ...lines.slice(block.end)]
}

// Pure (item 1): the baseline's actual category indent — the minimum indent among ALL
// its bullet lines (a well-formed plan's categories are always its shallowest bullets).
// `add` blocks are emitted relative to this, +4 per level, instead of a hardcoded
// absolute 4/8/12/16 scheme — real qa_plan_final.md places Category at column 0
// (parseQaPlan.mjs's level-0 rule), and a hardcoded scheme silently mis-levels every
// real add. Falls back to 0 (the real convention) for a baseline with no bullets yet.
function computeBaseIndent(lines) {
  const indents = lines.map((l) => l.match(BULLET_RE)).filter(Boolean).map((m) => m[1].length)
  return indents.length ? Math.min(...indents) : 0
}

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

// Pure: renders the HALT_REFINE_PARSE block (spec §5 step 0) — per-region line
// numbers + the expected indent shape. Report-only; the baseline is never rewritten.
function formatHaltRefineParse(regions, finalPath) {
  return [
    `HALT_REFINE_PARSE: ${regions.length} unparseable region(s) in ${finalPath}`,
    ...regions.map((r) => `  line ${r.line}: expected ${r.expectedIndent}, got ${r.got}`),
    'Hand-edits are never auto-reformatted — fix the indentation by hand, then re-run --refine.',
  ].join('\n')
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

// I/O: best-effort JSON load — ENOENT or malformed content both collapse to null,
// never throw. A spine failure must never block --refine (spec §5) — the caller
// treats null as "nothing usable here" and falls back to the stale spine.
async function loadJsonOrNull(path) {
  try {
    return JSON.parse(await readFile(path, 'utf8'))
  } catch {
    return null
  }
}

// I/O (P1 adversarial-review fix): like loadJsonOrNull, but preserves the
// ENOENT-vs-malformed distinction instead of collapsing both to null. Collapsing them
// is correct for the round-scoped resolver output (loadJsonOrNull above) — "missing"
// and "invalid" both legitimately mean "nothing usable yet this round, keep the stale
// spine". It is WRONG for coverage_spine.json itself: a malformed-but-PRESENT spine
// (corrupted after phase 2.5 already completed) collapsing to the SAME 'absent'
// message as a spine that never existed tells the operator to "run the phase pipeline
// (phase 2.5) for this feature first" — but phase 2.5's PHASE_ALREADY_COMPLETE guard
// makes that a no-op, so the corruption becomes permanently invisible/unfixable via
// the documented remediation. Never throws (a diagnosis failure must not block
// --refine either) — malformed JSON is reported via the returned shape, not thrown.
async function loadSpineWithDiagnosis(path) {
  let raw
  try {
    raw = await readFile(path, 'utf8')
  } catch (err) {
    if (err && err.code === 'ENOENT') return { status: 'absent', value: null, error: null }
    throw err
  }
  try {
    return { status: 'ok', value: JSON.parse(raw), error: null }
  } catch (err) {
    return { status: 'malformed', value: null, error: err.message }
  }
}

// Round-scoped resolver output — deliberately NOT coverage_spine.json itself. That
// path already holds stale content every round, which would fool runSingleAgent's
// readiness check (readExistingOutputIfReady) into treating the spine as "already
// resolved" and skipping dispatch entirely.
const SPINE_RESOLUTION_FILENAME = 'refine_spine_resolution.json'

// Pure-ish edge: prompt for the qa-spine-resolver agent's REFINE re-resolution (spec
// §5 step 2). Points at the prior spine (extend, don't discard) plus the same jira/
// confluence/registry/taxonomy inputs the agent's own role definition documents —
// mirrors spineResolverInputs.mjs's buildSpineResolverPrompt, minus feature-type
// re-decision (already pinned by phase 2.5; refine only refreshes dimensions, it
// never re-routes).
export function buildRefineSpineResolvePrompt({ featureId, runDir, task, resolutionPath }) {
  const t = task || {}
  return [
    `Re-resolve the coverage spine for ${featureId} against newly-arrived --refine evidence.`,
    '',
    'Feature-type routing (already decided by the orchestrator — do NOT re-decide it):',
    `  feature_type: ${t.feature_type ?? '(unconfirmed)'}`,
    `  legacy_reference: ${t.legacy_reference ?? 'null'}`,
    ...(t.type_unconfirmed ? ['  NOTE: type_unconfirmed — mark low-confidence dimensions unconfirmed with a reason.'] : []),
    '',
    'Inputs (read directly):',
    `  - ${join(runDir, 'coverage_spine.json')} (the prior spine — extend/refresh it against new evidence, do not drop confirmed rows without contradicting evidence)`,
    `  - ${join(runDir, 'context', `jira_issue_${featureId}.md`)}`,
    `  - ${join(runDir, 'context', `confluence_design_${featureId}.md`)}`,
    `  - ${join(runDir, 'context')} (scan for newly-arrived files — late Figma captures, operator supplements)`,
    `  - ${join(getSkillRoot(), 'references', 'surface-coordinates.md')} (Surface-coordinate registry — select {token, modes, def} verbatim)`,
    `  - ${join(getSkillRoot(), 'references', 'interrogation-taxonomy.md')} (backstop axes/values)`,
    '',
    `Write the refreshed coverage spine (same schema as coverage_spine.json) to: ${resolutionPath}`,
  ].join('\n')
}

// Edge (I/O): spec §5 step 2 — rerun the spine resolver on new evidence only. Reuses
// runPhase2_5.mjs's dispatch/resume machinery (runSingleAgent, agentName
// qa-spine-resolver, validateSpineShape schema validation on resume) and
// coverageSpine.mjs's mergeOperatorOverrides calling contract (the FULL accumulated
// operator_overrides — the stale spine's own set — not a delta). Idempotent across
// repeated resume invocations within one round: resolutionPath is left on disk for
// the caller (runRefine's commit phase) to archive only once the whole round
// succeeds, so a retry after a downstream failure (e.g. REFINE_DISPOSITIONS_INVALID)
// re-merges the same already-resolved output instead of re-dispatching the agent.
// Returns { refreshed: true, status: 'refreshed' } once a validated, override-merged
// spine has been written back to coverage_spine.json. `refreshed: false` covers THREE
// DISTINCT conditions the caller (and buildRefineDiffPrompt / buildRefineSpineStaleMessage
// below) must tell apart: status 'absent' — no coverage_spine.json exists for this run at
// all (phase 2.5 never ran; there is nothing to refresh and --refine cannot bootstrap
// one); status 'stale' with `spineMalformed` set — coverage_spine.json exists but is not
// valid JSON (P1 fix: distinct from 'absent' — the operator needs to fix/delete the file,
// not re-run a phase 2.5 that PHASE_ALREADY_COMPLETE will just no-op); and plain status
// 'stale' — a prior (parseable) spine exists but this round's resolver output was missing
// or failed schema validation, so the existing (possibly stale) spine is kept untouched.
// Never throws for a spine failure; DOES propagate OrchestratorSpawnSignal (the dispatch
// itself) to the caller unchanged. `contextBuilder` is injectable (round 2, F4 —
// same injected-deps style as commitRefinedPlan's fsOps) so its failure path is
// testable without corrupting the committed taxonomy reference; exported for the
// same reason.
export async function resolveRefineSpine(featureId, runDir, task, contextBuilder = buildRefineValidationContext) {
  const spinePath = join(runDir, 'coverage_spine.json')
  const spineDiagnosis = await loadSpineWithDiagnosis(spinePath)
  if (spineDiagnosis.status === 'absent') return { refreshed: false, status: 'absent' }
  if (spineDiagnosis.status === 'malformed') {
    // Treated as 'stale' (refine proceeds degraded, same as a valid-but-unrefreshed
    // spine) — but the caller must print the distinct REFINE_SPINE_MALFORMED message,
    // never the generic stale wording, so the parse error + path stay visible.
    return { refreshed: false, status: 'stale', spineMalformed: { path: spinePath, error: spineDiagnosis.error } }
  }
  const staleSpine = spineDiagnosis.value

  const resolutionPath = join(runDir, SPINE_RESOLUTION_FILENAME)
  let resolved = await loadJsonOrNull(resolutionPath)
  if (!resolved) {
    const prompt = buildRefineSpineResolvePrompt({ featureId, runDir, task, resolutionPath })
    await runSingleAgent(`refine-spine-${featureId}`, prompt, resolutionPath, { phaseId: 'refine', agentName: 'qa-spine-resolver' })
    // Under SPAWN_BRIDGE=orchestrator this throws OrchestratorSpawnSignal (relayed by
    // runRefine's main guard as SPAWN_MANIFEST); control returns here only after
    // --resume, once resolutionPath exists.
    resolved = await loadJsonOrNull(resolutionPath)
  }
  if (!resolved) return { refreshed: false, status: 'stale' }
  const sanitized = applySpineValueSanitizer(resolved)

  // Ship-blocked fix round 1, P0-C: spine_contract_version / source_accounting
  // are orchestrator-owned (RD-Q1/OQ-1) — the resolver's fresh re-resolution is
  // contractually forbidden from authoring them (the helper strips both).
  // Without carrying the v2 STAMP forward from the stale spine BEFORE
  // validation/merge, mergeOperatorOverrides below spreads the resolver's
  // fresh (unstamped) output and the plan silently reverts to pre-002 on every
  // --refine. taxonomy_dispositions is carried forward only when the fresh
  // output omits it entirely (a fresh re-resolution may legitimately update
  // dispositions).
  const carriedForward = carryForwardOrchestratorOwnedFields(sanitized, staleSpine)

  // The v2 gate keys off the PERSISTED spine_contract_version, so this leg
  // needs the same real validation context runPhase2_5.mjs builds (P0-A's bug
  // class applies here too) — an empty {} context both false-fails a
  // mechanically-complete v2 spine and vacuously no-ops the parity-evidence
  // escalation. Warnings are logged, never discarded.
  //
  // Fix round 2, Finding 4 (contract breach): the context builder can THROW —
  // parseTaxonomyAxisValues fail-louds with TAXONOMY_AXIS_UNRESOLVED on an
  // incompatible taxonomy-heading rename (RD-Q3), which is by-design on the
  // fresh-authoring path but violated this function's never-throw promise
  // here. Degrade: log the reason loudly, keep the stale spine, never block
  // --refine. (The builder performs no dispatch, so no OrchestratorSpawnSignal
  // can be swallowed by this catch.)
  let contextBundle
  try {
    contextBundle = await contextBuilder({ featureId, runDir, task, dimensions: carriedForward.dimensions })
  } catch (err) {
    console.warn(`[refine] REFINE_SPINE_CONTEXT_FAILED: ${err.message} — coverage spine kept stale this round (degraded, not silent)`)
    return { refreshed: false, status: 'stale' }
  }
  const { context: validationContext, sourceAccounting } = contextBundle

  // Fix round 2, Finding 2 (3-reviewer convergent): the stale source_accounting
  // describes evidence as it stood at ORIGINAL authoring time — persisting it
  // while gating on fresh evidence writes a lying block to disk (e.g. an
  // article `unreachable` then but restored since stays "unreachable" forever).
  // A v2-stamped spine gets the block RE-DERIVED from this round's inputs; a
  // pre-002 spine stays grandfathered (no stamp, no block — never upgraded).
  const refreshedSpine = carriedForward.spine_contract_version !== undefined
    ? { ...carriedForward, source_accounting: sourceAccounting }
    : carriedForward

  const validation = validateSpineShape(refreshedSpine, validationContext)
  for (const warning of validation.warnings || []) console.warn(`[refine] ${warning}`)
  if (!validation.ok) {
    // Fix round 2, Finding 3: the errors were silently discarded here,
    // leaving a reason-less REFINE_SPINE_STALE — surface each rejection
    // reason on the same warn channel before falling back to the stale spine.
    for (const err of validation.errors) console.warn(`[refine] spine re-resolution rejected: ${err}`)
    return { refreshed: false, status: 'stale' }
  }

  const merged = mergeOperatorOverrides(refreshedSpine, staleSpine.operator_overrides || { added: [], excluded: [] })
  // Fix round 1, Finding 4: sanitize platform_matrix[].token AFTER the merge —
  // an operator-override-added token (carried forward from the stale spine)
  // enters here and bypasses applySpineValueSanitizer entirely (dimensions
  // values only), same as the phase-2.5 leg (runPhase2_5.mjs).
  const fullySanitized = sanitizePlatformMatrixTokens(merged)
  await writeJson(spinePath, fullySanitized)
  return { refreshed: true, status: 'refreshed' }
}

// I/O edge (ship-blocked fix round 1, P0-C; round 2, F2): assembles the refine
// leg's validateSpineShape context the SAME way runPhase2_5.mjs does (reuses
// readSpineContractInputs) — feature-type routing is already decided and
// never re-resolved by refine, so `routing` is just the task's pinned
// feature_type. Also returns the freshly-derived `sourceAccounting` so the
// caller can attach THIS round's honest block to a v2-stamped spine (round 2,
// F2) instead of persisting the stale one. `env` defaults to process.env
// (refine.mjs already reaches for process.env directly elsewhere, e.g.
// jiraBaseUrl below).
async function buildRefineValidationContext({ featureId, runDir, task, dimensions }) {
  const parityMapEntry = await readParityMapEntry(featureId)
  const capabilityMatrixPaths = await resolveCapabilityMatrixPaths(parityMapEntry)
  const stanzas = await readCapabilityMatrixStanzas(capabilityMatrixPaths)
  const { sourceInputs, taxonomyAxisValues, featureType } = await readSpineContractInputs({
    featureId,
    runDir,
    routing: { feature_type: task?.feature_type ?? null },
    parityMapEntry,
    capabilityMatrixPaths,
    stanzas,
    dimensions,
  })
  const sourceAccounting = deriveSourceAccounting(sourceInputs)
  const capabilityEntry = sourceAccounting.find((e) => e.source === 'capability_matrix')
  return {
    context: { featureType, capabilityEvidenceConsumed: capabilityEntry?.outcome === 'used', taxonomyAxisValues },
    sourceAccounting,
  }
}

// Pure: the REFINE_SPINE_STALE remediation text, split by resolveRefineSpine's real
// outcome (Finding 2, extended by P1). The bootstrap case ('absent' — no
// coverage_spine.json ever existed for this run) must never tell the operator to
// "re-run --refine": --refine only refreshes an existing spine, it never creates one,
// so that remediation would loop forever. The malformed case (P1 — `malformed` set,
// coverage_spine.json exists but failed to parse) gets its OWN distinct, visible
// message naming the exact path and parse error — collapsing it into either the
// bootstrap wording (which sends the operator to a phase 2.5 that PHASE_ALREADY_COMPLETE
// will just no-op) or the generic degraded wording (which never mentions the file is
// actually corrupt, not just unrefreshed) would leave the corruption effectively
// invisible. The plain degraded case (a prior, PARSEABLE spine exists but this round's
// resolver output was missing/invalid) keeps the original check/re-run wording, since
// re-running --refine legitimately retries the resolver dispatch.
export function buildRefineSpineStaleMessage(status, malformed) {
  if (status === 'absent') {
    return 'REFINE_SPINE_STALE: no coverage_spine.json exists for this run — refine proceeds without spine dimensions; to add them, run the phase pipeline (phase 2.5) for this feature first'
  }
  if (malformed) {
    return `REFINE_SPINE_MALFORMED: ${malformed.path} — ${malformed.error}; fix or delete the file, then re-run --refine`
  }
  return 'REFINE_SPINE_STALE: spine not re-resolved against new evidence this round — dimensions may lag; check coverage_spine.json / refine_spine_resolution.json and re-run --refine'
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

  // Dynamic import (not a static top-level import) deliberately: runPhase.mjs
  // statically imports `buildEvidenceManifest` FROM this module already — a static
  // top-level import in the other direction would be circular. Mirrors this
  // codebase's own established idiom for lazy cross-module reuse (runPhase.mjs
  // itself dynamic-imports finalPlanHeader.mjs/objectsManifestEmitter.mjs/etc.).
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
  // (captureFigmaProbe + decidePreflight + FQPO_ALLOW_PROVISIONAL_UX). 'halt' exits 3 with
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
  const postGateManifest = await buildRefineEvidenceManifest(runDir)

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
  const spineResolution = await resolveRefineSpine(featureId, runDir, state.task)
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
    const { reRenderClearedFigmaHeader } = await import('./finalPlanHeader.mjs')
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

  state.task = taskAfterClear
  await saveState(state)

  const xmindmarkPath = join(runDir, 'qa_plan_final.xmindmark')
  const finalizationRecordPath = join(runDir, 'context', `finalization_record_${featureId}.md`)
  await writeXmindmarkCompanion(xmindmarkPath, finalPath, finalizationRecordPath, ts, runDir)

  // Recomputed fresh (not the `currManifest` snapshot taken before the spine-resolve
  // leg above) — resolveRefineSpine may have overwritten coverage_spine.json in
  // place, and buildRefineEvidenceManifest hashes that file too. Persisting the
  // stale pre-resolve snapshot would record a hash mismatching what is actually on
  // disk, making the NEXT refine round see a false "new evidence" on the spine alone.
  await writeJson(manifestPath, await buildRefineEvidenceManifest(runDir))

  console.log(`REFINE_APPLIED: ${featureId} — ${auditSidecar.removed.length} scenario(s) merged/superseded, qa_plan_final.md updated`)
}

if (fileURLToPath(import.meta.url) === resolve(process.argv[1] || '')) {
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
